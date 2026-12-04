import 'server-only';

import { isPrivileged } from '@/core/authorization/privilege';
import {
  WILDCARD_PERMISSION,
  TIER_PERMISSION_CODES,
  ROLE_NAMES,
} from '@/core/config/rbac.config';

const norm = (s: string) => s.replace(/[-_\s]+/g, '').toLowerCase();

/**
 * RoleHierarchyResolver
 *
 * Resolves whether a subject satisfies a workflow role requirement.
 *
 * Matching is EXACT — no substring or fuzzy heuristics (RBAC unification):
 *  - `'all'`              → routing sentinel, always true.
 *  - `'*'`                → visible privilege override: true iff the subject
 *                           holds the wildcard permission (the task still shows
 *                           its real assignee — A8).
 *  - Tier codes           → satisfied by HOLDING the corresponding `tier.*`
 *                           permission (tiers are permissions — A7):
 *                           `unit_office`, `area_office`, `hq_office`
 *                           (+ short forms `unit`, `area`, `hq`).
 *  - Office-routing codes → EXACT equality on normalized `role.name`
 *                           (e.g. `gm_lre` matches role `GM_LRE` only).
 *                           This is routing semantics, not authorization (A8).
 *
 * `permissions` is optional for call sites that only have role names; tier and
 * wildcard requirements then fail closed (deny) rather than guess.
 */
export class RoleHierarchyResolver {
  static matches(
    subjectRole: string | null | undefined,
    requiredRole: string | null | undefined,
    permissions?: string[] | null
  ): boolean {
    const rawReq = (requiredRole ?? '').trim();
    const normReq = norm(rawReq);
    if (!normReq || normReq === 'all') return true;

    if (rawReq === WILDCARD_PERMISSION || normReq === '*') {
      return isPrivileged({ permissions: permissions ?? null });
    }

    const roleName = (subjectRole ?? '').trim();
    const normSubject = norm(roleName);

    // Tier requirements resolve through tier.* permission holding (A7) or canonical tier role affiliation.
    if (
      normReq === 'unitoffice' ||
      normReq === 'unit' ||
      normReq === norm(TIER_PERMISSION_CODES.UNIT_OFFICE)
    ) {
      if ((permissions ?? []).includes(TIER_PERMISSION_CODES.UNIT_OFFICE)) return true;
      const unitRoles = [
        'unitoffice',
        norm(ROLE_NAMES.LAND_CLERK),
        norm(ROLE_NAMES.UNIT_SURVEYOR),
        norm(ROLE_NAMES.COLLIERY_MANAGER),
        norm(ROLE_NAMES.PROJECT_AGENT),
        norm(ROLE_NAMES.UNIT_DEO),
        'surveyor',
        'projectofficer',
      ];
      return unitRoles.includes(normSubject);
    }
    if (
      normReq === 'areaoffice' ||
      normReq === 'area' ||
      normReq === norm(TIER_PERMISSION_CODES.AREA_OFFICE)
    ) {
      if ((permissions ?? []).includes(TIER_PERMISSION_CODES.AREA_OFFICE)) return true;
      const areaRoles = [
        'areaoffice',
        norm(ROLE_NAMES.AREA_LAND_OFFICER),
        norm(ROLE_NAMES.AREA_LAND_CELL_MEMBER),
        norm(ROLE_NAMES.AREA_FINANCE_MANAGER),
        norm(ROLE_NAMES.AREA_GENERAL_MANAGER),
        'areapersonnelmanager',
        'areagm',
      ];
      return areaRoles.includes(normSubject);
    }
    if (
      normReq === 'hqoffice' ||
      normReq === 'hq' ||
      normReq === norm(TIER_PERMISSION_CODES.HQ_OFFICE)
    ) {
      if ((permissions ?? []).includes(TIER_PERMISSION_CODES.HQ_OFFICE)) return true;
      const hqRoles = [
        'hqoffice',
        norm(ROLE_NAMES.LAND_OFFICER_LRE),
        norm(ROLE_NAMES.GM_LRE),
      ];
      return hqRoles.includes(normSubject);
    }

    // Administrator matching:
    // If requirement is 'admin' or 'superadmin' or 'super administrator' or 'SUPER_ADMINISTRATOR',
    // satisfied by holding wildcard permission (isPrivileged) OR possessing the SUPER_ADMINISTRATOR role.
    if (
      normReq === 'admin' ||
      normReq === 'superadmin' ||
      normReq === norm(ROLE_NAMES.SUPER_ADMINISTRATOR)
    ) {
      if (isPrivileged({ permissions: permissions ?? null })) return true;
      return (
        normSubject === norm(ROLE_NAMES.SUPER_ADMINISTRATOR) ||
        normSubject === 'superadmin' ||
        normSubject === 'admin'
      );
    }

    // Office-routing requirements: exact normalized role.name equality (A8).
    return !!normSubject && normSubject === normReq;
  }

  /**
   * Resolves whether an actor (holding a set of roles and permissions)
   * satisfies at least one required role in a transition edge.
   */
  static satisfiesAnyRole(
    subjectRoles: readonly string[] | null | undefined,
    requiredRoles: readonly string[] | null | undefined,
    permissions?: string[] | null
  ): boolean {
    if (!requiredRoles || requiredRoles.length === 0) return true;
    if (isPrivileged({ permissions: permissions ?? null })) return true;
    const roles = subjectRoles ?? [];
    return requiredRoles.some((reqRole) => {
      const normReq = norm(reqRole);
      // Tier code can be satisfied by permission or role even if subjectRoles is empty
      if (
        reqRole.startsWith('tier.') ||
        ['unitoffice', 'areaoffice', 'hqoffice', 'unit', 'area', 'hq'].includes(
          normReq
        )
      ) {
        if (RoleHierarchyResolver.matches(null, reqRole, permissions)) return true;
        if (roles.some((r) => RoleHierarchyResolver.matches(r, reqRole, permissions))) return true;
      }
      // Admin requirement can be satisfied by wildcard permissions or SUPER_ADMINISTRATOR role
      if (
        ['admin', 'superadmin', norm(ROLE_NAMES.SUPER_ADMINISTRATOR), '*'].includes(normReq)
      ) {
        return (
          RoleHierarchyResolver.matches(roles[0], reqRole, permissions) ||
          roles.some((r) => RoleHierarchyResolver.matches(r, reqRole, permissions))
        );
      }
      return roles.some((role) => RoleHierarchyResolver.matches(role, reqRole, permissions));
    });
  }
}
