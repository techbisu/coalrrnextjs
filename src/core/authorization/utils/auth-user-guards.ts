import { isPrivileged, type PrivilegeSubject } from '../privilege';
export { isPrivileged, type PrivilegeSubject };

export interface AuthUserSubject extends PrivilegeSubject {
  id?: string | number | null;
  designation?: string | null;
  name?: string | null;
  email?: string | null;
}

function normalizeRole(role: string): string {
  return role.toLowerCase().replace(/[-_\s]/g, '');
}

/**
 * Global helper to check if an auth user possesses a specific role.
 * Standardizes role comparison across all layers (case- and delimiter-insensitive exact match).
 * Strict RBAC: No artificial aliases or hardcoded mappings.
 */
export function hasRole(user: AuthUserSubject | null | undefined, role: string): boolean {
  if (!user || !user.roles || user.roles.length === 0 || !role) return false;
  const target = normalizeRole(role);
  return user.roles.some((r) => typeof r === 'string' && normalizeRole(r) === target);
}

/**
 * Global helper to check if an auth user possesses any of the specified roles.
 */
export function hasAnyRole(user: AuthUserSubject | null | undefined, roles: readonly string[]): boolean {
  if (!user || !user.roles || !roles || roles.length === 0) return false;
  return roles.some((role) => hasRole(user, role));
}

/**
 * Global helper to check if an auth user possesses all of the specified roles.
 */
export function hasAllRoles(user: AuthUserSubject | null | undefined, roles: readonly string[]): boolean {
  if (!user || !user.roles || !roles || roles.length === 0) return false;
  return roles.every((role) => hasRole(user, role));
}

/**
 * Global helper to check if an auth user possesses a specific permission key (or any of the keys if an array is provided).
 * Always respects elevated wildcard privilege via `isPrivileged(user)`.
 */
export function hasPermission(user: AuthUserSubject | null | undefined, permission: string | readonly string[]): boolean {
  if (!user) return false;
  if (isPrivileged(user)) return true;
  const userPerms = user.permissions ?? [];
  if (Array.isArray(permission)) {
    return permission.some((p) => userPerms.includes(p));
  }
  return userPerms.includes(permission as string);
}

/**
 * Global helper to check if an auth user possesses any of the specified permission keys.
 * Always respects elevated wildcard privilege via `isPrivileged(user)`.
 */
export function hasAnyPermission(user: AuthUserSubject | null | undefined, permissions: readonly string[]): boolean {
  if (!user) return false;
  if (isPrivileged(user)) return true;
  return permissions.some((p) => (user.permissions ?? []).includes(p));
}

/**
 * Global helper to check if an auth user possesses all of the specified permission keys.
 * Always respects elevated wildcard privilege via `isPrivileged(user)`.
 */
export function hasAllPermissions(user: AuthUserSubject | null | undefined, permissions: readonly string[]): boolean {
  if (!user) return false;
  if (isPrivileged(user)) return true;
  return permissions.every((p) => (user.permissions ?? []).includes(p));
}
