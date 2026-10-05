import { describe, it, expect } from 'vitest';
import {
  hasRole,
  hasAnyRole,
  hasAllRoles,
  hasPermission,
  hasAnyPermission,
  hasAllPermissions,
  isPrivileged,
} from '@/core/authorization/utils/auth-user-guards';
import { WILDCARD_PERMISSION } from '@/core/config/rbac.config';

describe('auth-user-guards unit tests', () => {
  describe('hasRole', () => {
    it('returns false for null/undefined user or empty roles', () => {
      expect(hasRole(null, 'citizen')).toBe(false);
      expect(hasRole(undefined, 'citizen')).toBe(false);
      expect(hasRole({}, 'citizen')).toBe(false);
      expect(hasRole({ roles: [] }, 'citizen')).toBe(false);
    });

    it('matches case-insensitively and delimiter-insensitively', () => {
      expect(hasRole({ roles: ['Citizen'] }, 'citizen')).toBe(true);
      expect(hasRole({ roles: ['super_admin'] }, 'superadmin')).toBe(true);
      expect(hasRole({ roles: ['Area GM'] }, 'area-gm')).toBe(true);
      expect(hasRole({ roles: ['director'] }, 'board')).toBe(false);
    });
  });

  describe('hasAnyRole', () => {
    it('matches when user has any of the specified roles', () => {
      const user = { roles: ['director'] };
      expect(hasAnyRole(user, ['director', 'cmd', 'board'])).toBe(true);
      expect(hasAnyRole(user, ['cmd', 'board'])).toBe(false);
    });

    it('handles readonly arrays', () => {
      const allowedRoles = ['Super Administrator', 'Area GM'] as const;
      const user = { roles: ['Area GM'] };
      expect(hasAnyRole(user, allowedRoles)).toBe(true);
    });
  });

  describe('hasAllRoles', () => {
    it('returns true only if user has all specified roles', () => {
      const user = { roles: ['director', 'cmd'] };
      expect(hasAllRoles(user, ['director', 'cmd'])).toBe(true);
      expect(hasAllRoles(user, ['director', 'board'])).toBe(false);
    });
  });

  describe('hasPermission & hasAnyPermission', () => {
    it('respects wildcard elevated privilege', () => {
      const admin = { permissions: [WILDCARD_PERMISSION] };
      expect(hasPermission(admin, 'document.review')).toBe(true);
      expect(hasAnyPermission(admin, ['document.review', 'document.sign'])).toBe(true);
      expect(isPrivileged(admin)).toBe(true);
    });

    it('checks specific permissions for standard users', () => {
      const user = { permissions: ['document.review', 'workflow.approve'] };
      expect(hasPermission(user, 'document.review')).toBe(true);
      expect(hasPermission(user, 'document.sign')).toBe(false);
      expect(hasAnyPermission(user, ['document.download_docx', 'document.edit', 'document.generate'])).toBe(false);
      expect(hasAnyPermission(user, ['form_vii.review', 'document.review'])).toBe(true);
    });

    it('returns false for null or undefined users', () => {
      expect(hasPermission(null, 'document.review')).toBe(false);
      expect(hasAnyPermission(undefined, ['document.review'])).toBe(false);
    });
  });

  describe('hasAllPermissions', () => {
    it('checks if user possesses all specified permissions', () => {
      const user = { permissions: ['document.review', 'document.sign'] };
      expect(hasAllPermissions(user, ['document.review', 'document.sign'])).toBe(true);
      expect(hasAllPermissions(user, ['document.review', 'document.delete'])).toBe(false);
    });
  });
});
