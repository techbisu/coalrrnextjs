import { describe, it, expect, vi, beforeEach } from 'vitest';
import { authorizeApi, authorizeModuleApi } from '@/core/authorization/middleware/authorize';
import { getCurrentUser } from '@/lib/auth';
import { authService } from '@/infrastructure/di/Container';
import { PATCH, DELETE } from '@/app/api/milestones/[entityType]/[entityId]/[milestoneId]/route';
import { db } from '@/lib/db';
import { NextRequest } from 'next/server';

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(),
}));

vi.mock('@/infrastructure/di/Container', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    authService: {
      can: vi.fn(),
      canAny: vi.fn(),
    },
    Container: {
      ...actual.Container,
      authService: {
        can: vi.fn(),
        canAny: vi.fn(),
      },
    },
  };
});

vi.mock('@/lib/db', () => ({
  db: {
    manual_milestone: {
      findUnique: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  },
}));

describe('authorizeApi Contract & Milestone Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('authorizeApi Contract', () => {
    it('returns { success: false, response } with status 401 when no session exists', async () => {
      vi.mocked(getCurrentUser).mockResolvedValue(null);

      const result = await authorizeApi('proposal.view');

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.response.status).toBe(401);
      }
    });

    it('returns { success: false, response } with status 403 when user lacks permission', async () => {
      vi.mocked(getCurrentUser).mockResolvedValue({
        id: '123',
        name: 'Regular User',
        email: 'user@example.com',
        roles: ['Surveyor'],
        permissions: ['survey.view'],
      } as any);
      vi.mocked(authService.canAny).mockResolvedValue(false);

      const result = await authorizeApi('proposal.view');

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.response.status).toBe(403);
      }
    });

    it('does not leak sensitive permissions or roles arrays to console logs on access denial', async () => {
      const consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const consoleDebugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {});

      vi.mocked(getCurrentUser).mockResolvedValue({
        id: '123',
        name: 'Regular User',
        email: 'user@example.com',
        roles: ['Surveyor', 'SecretAdminRole'],
        permissions: ['survey.view', 'secret.management.perm'],
      } as any);
      vi.mocked(authService.canAny).mockResolvedValue(false);

      const result = await authorizeApi('proposal.view');
      expect(result.success).toBe(false);

      for (const call of consoleLogSpy.mock.calls) {
        const text = call.map(String).join(' ');
        expect(text).not.toContain('Permissions array');
        expect(text).not.toContain('Roles array');
        expect(text).not.toContain('secret.management.perm');
      }

      consoleLogSpy.mockRestore();
      consoleDebugSpy.mockRestore();
    });

    it('returns { success: true, user } when user has permission', async () => {
      const mockUser = {
        id: '123',
        name: 'Authorized User',
        email: 'user@example.com',
        roles: ['Surveyor'],
        permissions: ['proposal.view'],
      } as any;
      vi.mocked(getCurrentUser).mockResolvedValue(mockUser);
      vi.mocked(authService.canAny).mockResolvedValue(true);

      const result = await authorizeApi('proposal.view');

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.user).toEqual(mockUser);
      }
    });
  });

  describe('Milestone route: PATCH /api/milestones/[entityType]/[entityId]/[milestoneId]', () => {
    it('short-circuits safely with 401 when authorizeApi fails with unauthenticated user', async () => {
      vi.mocked(getCurrentUser).mockResolvedValue(null);

      const req = new NextRequest('http://localhost/api/milestones/proposal/prop-1/ms-1', {
        method: 'PATCH',
        body: JSON.stringify({ remarks: 'Updated' }),
      });

      const response = await PATCH(req, {
        params: Promise.resolve({ entityType: 'proposal', entityId: 'prop-1', milestoneId: 'ms-1' }),
      });

      expect(response.status).toBe(401);
      expect(db.manual_milestone.findUnique).not.toHaveBeenCalled();
    });

    it('returns 403 when user lacks milestone allowed roles', async () => {
      vi.mocked(getCurrentUser).mockResolvedValue({
        id: '123',
        name: 'Guest',
        roles: ['GuestRole'],
        permissions: ['proposal.edit'],
      } as any);
      vi.mocked(authService.canAny).mockResolvedValue(true);

      const req = new NextRequest('http://localhost/api/milestones/proposal/prop-1/ms-1', {
        method: 'PATCH',
        body: JSON.stringify({ remarks: 'Updated' }),
      });

      const response = await PATCH(req, {
        params: Promise.resolve({ entityType: 'proposal', entityId: 'prop-1', milestoneId: 'ms-1' }),
      });

      expect(response.status).toBe(403);
      const data = await response.json();
      expect(data.error).toBe('Forbidden');
    });

    it('allows edit when user has allowed role (Area GM)', async () => {
      vi.mocked(getCurrentUser).mockResolvedValue({
        id: '123',
        name: 'Area GM John',
        roles: ['Area General Manager'],
        permissions: ['proposal.edit'],
      } as any);
      vi.mocked(authService.canAny).mockResolvedValue(true);
      vi.mocked(db.manual_milestone.findUnique).mockResolvedValue({
        id: 'ms-1',
        entity_id: 'prop-1',
        entity_type: 'proposal',
        milestone_type: 'GENERAL',
        authority_name: 'Auth',
        reference_no: 'REF-1',
        outcome: 'PENDING',
        remarks: 'Old remarks',
        document_id: null,
      } as any);
      vi.mocked(db.manual_milestone.update).mockResolvedValue({
        id: 'ms-1',
        remarks: 'New remarks',
      } as any);

      const req = new NextRequest('http://localhost/api/milestones/proposal/prop-1/ms-1', {
        method: 'PATCH',
        body: JSON.stringify({ remarks: 'New remarks' }),
      });

      const response = await PATCH(req, {
        params: Promise.resolve({ entityType: 'proposal', entityId: 'prop-1', milestoneId: 'ms-1' }),
      });

      expect(response.status).toBe(200);
      const data = await response.json();
      expect(data.remarks).toBe('New remarks');
    });
  });

  describe('Milestone route: DELETE /api/milestones/[entityType]/[entityId]/[milestoneId]', () => {
    it('short-circuits safely with 401 when authorizeApi fails', async () => {
      vi.mocked(getCurrentUser).mockResolvedValue(null);

      const req = new NextRequest('http://localhost/api/milestones/proposal/prop-1/ms-1', {
        method: 'DELETE',
      });

      const response = await DELETE(req, {
        params: Promise.resolve({ entityType: 'proposal', entityId: 'prop-1', milestoneId: 'ms-1' }),
      });

      expect(response.status).toBe(401);
      expect(db.manual_milestone.delete).not.toHaveBeenCalled();
    });
  });
});
