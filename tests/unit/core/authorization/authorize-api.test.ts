import { describe, it, expect, vi, beforeEach } from 'vitest';
import { authorizeApi, authorizeModuleApi, isCitizenAuthUser } from '@/core/authorization/middleware/authorize';
import { CITIZEN_CAPABILITIES } from '@/core/authorization/config/citizen-capabilities.config';
import { getCurrentUser } from '@/lib/auth';
import { getCurrentCitizen } from '@/lib/citizen-auth';
import { authService } from '@/infrastructure/di/Container';
import { PATCH, DELETE } from '@/app/api/milestones/[entityType]/[entityId]/[milestoneId]/route';
import { GET as employmentGet } from '@/app/api/employment/route';
import { GET as disbursementOrdersGet, POST as disbursementOrdersPost } from '@/app/api/disbursement/orders/route';
import { GET as docInstancesGet } from '@/app/api/document-engine/instances/route';
import { GET as projectsGet, POST as projectsPost } from '@/app/api/projects/route';
import { GET as projectDetailGet, PATCH as projectDetailPatch, DELETE as projectDetailDelete } from '@/app/api/projects/[id]/route';
import { db } from '@/lib/db';
import { NextRequest } from 'next/server';

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(),
}));

vi.mock('@/lib/citizen-auth', () => ({
  getCurrentCitizen: vi.fn().mockResolvedValue(null),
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
    process: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
  },
}));

describe('authorizeApi Contract & Milestone Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCurrentCitizen).mockResolvedValue(null);
    vi.mocked(getCurrentUser).mockResolvedValue(null);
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

  describe('Plan 15.02 Dual-Realm authorizeApi() & Enumeration Lockdowns', () => {
    const sampleCitizen = {
      id: 'cit-1',
      name: 'Ramesh Citizen',
      full_name: 'Ramesh Citizen',
      pan_hash: 'hash-pan-1',
      pan_last4: '1234',
      pan_number: 'ABCDE1234F',
      kyc_status: 'VERIFIED',
      status: 'ACTIVE',
      owner_id: 'own-1',
    };

    it('rejects citizen session with 403 when allowCitizen is omitted or false (fail-closed default)', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue(sampleCitizen as any);
      vi.mocked(getCurrentUser).mockResolvedValue(null);

      const defaultRes = await authorizeApi('claim.view');
      expect(defaultRes.success).toBe(false);
      if (!defaultRes.success) expect(defaultRes.response.status).toBe(403);

      const explicitFalseRes = await authorizeApi('claim.view', { allowCitizen: false });
      expect(explicitFalseRes.success).toBe(false);
      if (!explicitFalseRes.success) expect(explicitFalseRes.response.status).toBe(403);
    });

    it('evaluates OR-permission arrays consistently via .some() when allowCitizen: true and sets is_citizen: true', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue(sampleCitizen as any);
      vi.mocked(getCurrentUser).mockResolvedValue(null);

      const result = await authorizeApi(['claim.view', 'dashboard.view', 'project.view', '*'], {
        allowCitizen: true,
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(isCitizenAuthUser(result.user)).toBe(true);
        expect(result.user.id).toBe('cit-1');
        expect(result.user.pan_hash).toBe('hash-pan-1');
      }
    });

    it('denies citizen session even with allowCitizen: true when OR-array contains only "*" or removed staff permissions', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue(sampleCitizen as any);
      vi.mocked(getCurrentUser).mockResolvedValue(null);

      for (const perms of [['*'], ['employment.view'], ['disbursement.view'], ['project.view'], ['claim.approve']]) {
        const res = await authorizeApi(perms, { allowCitizen: true });
        expect(res.success).toBe(false);
        if (!res.success) expect(res.response.status).toBe(403);
      }
    });

    it('logs security warning on dual-cookie collision and prevents citizen elevation on allowCitizen: true', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        vi.mocked(getCurrentCitizen).mockResolvedValue(sampleCitizen as any);
        vi.mocked(getCurrentUser).mockResolvedValue({
          id: 'staff-1',
          name: 'Staff Officer',
          roles: ['Surveyor'],
          permissions: ['claim.approve', 'employment.view'],
        } as any);
        vi.mocked(authService.canAny).mockResolvedValue(true);

        // Dual-realm route: citizen stays citizen, cannot borrow staff's claim.approve
        const dualDenied = await authorizeApi('claim.approve', { allowCitizen: true });
        expect(dualDenied.success).toBe(false);
        if (!dualDenied.success) expect(dualDenied.response.status).toBe(403);

        // Staff-only route: uses staff session without mixing citizen attributes
        const staffAllowed = await authorizeApi('employment.view', { allowCitizen: false });
        expect(staffAllowed.success).toBe(true);
        if (staffAllowed.success) {
          expect(isCitizenAuthUser(staffAllowed.user)).toBe(false);
          expect(staffAllowed.user.id).toBe('staff-1');
        }

        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining('Dual-realm session collision'),
          expect.objectContaining({ citizenId: 'cit-1', staffUserId: 'staff-1' })
        );
      } finally {
        warnSpy.mockRestore();
      }
    });

    it('rejects citizen sessions in authorizeModuleApi with 403 Forbidden', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue(sampleCitizen as any);
      vi.mocked(getCurrentUser).mockResolvedValue(null);

      const res = await authorizeModuleApi('LAND_SCHEDULE', 'view');
      expect(res.success).toBe(false);
      if (!res.success) expect(res.response.status).toBe(403);
    });

    it('blocks citizen sessions (403) on /api/employment, /api/disbursement/orders, /api/document-engine/instances, /api/projects, and /api/projects/[id]', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue(sampleCitizen as any);
      vi.mocked(getCurrentUser).mockResolvedValue(null);

      const empRes = await employmentGet(new NextRequest('http://localhost/api/employment'));
      expect(empRes.status).toBe(403);

      const disbGetRes = await disbursementOrdersGet(
        new NextRequest('http://localhost/api/disbursement/orders?proposal_id=p1')
      );
      expect(disbGetRes.status).toBe(403);

      const disbPostRes = await disbursementOrdersPost(
        new NextRequest('http://localhost/api/disbursement/orders', { method: 'POST', body: '{}' })
      );
      expect(disbPostRes.status).toBe(403);

      const instRes = await docInstancesGet(
        new NextRequest('http://localhost/api/document-engine/instances?template_code=FORM_II')
      );
      expect(instRes.status).toBe(403);

      const projListRes = await projectsGet(new NextRequest('http://localhost/api/projects'));
      expect(projListRes.status).toBe(403);

      const projCreateRes = await projectsPost(
        new NextRequest('http://localhost/api/projects', { method: 'POST', body: '{}' })
      );
      expect(projCreateRes.status).toBe(403);

      const projCtx = { params: Promise.resolve({ id: 'PRJ-1' }) };
      const projGetRes = await projectDetailGet(new NextRequest('http://localhost/api/projects/PRJ-1'), projCtx);
      expect(projGetRes.status).toBe(403);

      const projPatchRes = await projectDetailPatch(
        new NextRequest('http://localhost/api/projects/PRJ-1', { method: 'PATCH', body: '{}' }),
        projCtx
      );
      expect(projPatchRes.status).toBe(403);

      const projDelRes = await projectDetailDelete(
        new NextRequest('http://localhost/api/projects/PRJ-1', { method: 'DELETE' }),
        projCtx
      );
      expect(projDelRes.status).toBe(403);
    });

    it('CITIZEN_CAPABILITIES includes citizen-scoped permissions and excludes broad staff browse or wildcard permissions', () => {
      expect(CITIZEN_CAPABILITIES).toContain('citizen.claims.view');
      expect(CITIZEN_CAPABILITIES).toContain('citizen.documents.view');
      expect(CITIZEN_CAPABILITIES).toContain('citizen.employment.view.own');
      expect(CITIZEN_CAPABILITIES).toContain('citizen.disbursement.view.own');
      expect(CITIZEN_CAPABILITIES).toContain('claim.view');
      expect(CITIZEN_CAPABILITIES).toContain('claim.edit');

      for (const forbiddenCap of [
        'employment.view',
        'disbursement.view',
        'project.view',
        'document.admin',
        'document.sign',
        'document.delete',
        'claim.approve',
        'claim.certify',
        'workflow.transition',
        '*',
      ]) {
        expect(CITIZEN_CAPABILITIES).not.toContain(forbiddenCap);
      }
      expect(CITIZEN_CAPABILITIES.some((cap) => cap.includes('*'))).toBe(false);
    });

    it('rejects allowCitizen: false even when citizen holds an explicit citizen capability, and preserves staff authService.canAny on allowCitizen: true', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue(sampleCitizen as any);
      vi.mocked(getCurrentUser).mockResolvedValue(null);

      const deniedExplicitCitizenCap = await authorizeApi('citizen.claims.view', { allowCitizen: false });
      expect(deniedExplicitCitizenCap.success).toBe(false);
      if (!deniedExplicitCitizenCap.success) {
        expect(deniedExplicitCitizenCap.response.status).toBe(403);
      }

      // OR-array where citizen capability appears AFTER non-citizen permissions and '*'
      const orArrayRes = await authorizeApi(['dashboard.view', '*', 'citizen.claims.view'], {
        allowCitizen: true,
      });
      expect(orArrayRes.success).toBe(true);
      if (orArrayRes.success) {
        expect(isCitizenAuthUser(orArrayRes.user)).toBe(true);
      }

      // When only staff session is present on allowCitizen: true, staff canAny() is evaluated normally
      vi.mocked(getCurrentCitizen).mockResolvedValue(null);
      const staffUser = {
        id: 'staff-99',
        name: 'LRE Officer',
        roles: ['Land Officer LRE'],
        permissions: ['dashboard.view'],
      } as any;
      vi.mocked(getCurrentUser).mockResolvedValue(staffUser);
      vi.mocked(authService.canAny).mockResolvedValue(true);

      const staffRes = await authorizeApi(['claim.view', 'dashboard.view', '*'], {
        allowCitizen: true,
      });
      expect(staffRes.success).toBe(true);
      expect(authService.canAny).toHaveBeenCalledWith('staff-99', ['claim.view', 'dashboard.view', '*']);
      if (staffRes.success) {
        expect(isCitizenAuthUser(staffRes.user)).toBe(false);
        expect(staffRes.user.id).toBe('staff-99');
      }
    });
  });

  describe('Next.js DYNAMIC_SERVER_USAGE & Session Error Handling', () => {
    it('rethrows DYNAMIC_SERVER_USAGE from authorizeApi() without logging session resolution warnings', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const dynamicErr = Object.assign(
        new Error('Dynamic server usage: Route /workflows couldn\'t be rendered statically because it used cookies.'),
        { digest: 'DYNAMIC_SERVER_USAGE' }
      );

      try {
        vi.mocked(getCurrentCitizen).mockRejectedValueOnce(dynamicErr);
        await expect(authorizeApi('workflow.view')).rejects.toThrow(dynamicErr);
        expect(warnSpy).not.toHaveBeenCalled();

        vi.mocked(getCurrentCitizen).mockResolvedValueOnce(null);
        vi.mocked(getCurrentUser).mockRejectedValueOnce(dynamicErr);
        await expect(authorizeApi('workflow.view')).rejects.toThrow(dynamicErr);
        expect(warnSpy).not.toHaveBeenCalled();
      } finally {
        warnSpy.mockRestore();
      }
    });

    it('rethrows DYNAMIC_SERVER_USAGE from authorizeModuleApi() without logging session resolution warnings', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const dynamicErr = Object.assign(
        new Error('Dynamic server usage: Route /rnr-asset couldn\'t be rendered statically because it used cookies.'),
        { digest: 'DYNAMIC_SERVER_USAGE' }
      );

      try {
        vi.mocked(getCurrentCitizen).mockRejectedValueOnce(dynamicErr);
        await expect(authorizeModuleApi('LAND_SCHEDULE', 'view')).rejects.toThrow(dynamicErr);
        expect(warnSpy).not.toHaveBeenCalled();

        vi.mocked(getCurrentCitizen).mockResolvedValueOnce(null);
        vi.mocked(getCurrentUser).mockRejectedValueOnce(dynamicErr);
        await expect(authorizeModuleApi('LAND_SCHEDULE', 'view')).rejects.toThrow(dynamicErr);
        expect(warnSpy).not.toHaveBeenCalled();
      } finally {
        warnSpy.mockRestore();
      }
    });

    it('still logs console.warn and returns 401 when genuine non-Next errors occur during session resolution', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const citizenDbErr = new Error('Citizen DB connection timeout');
      const staffDbErr = new Error('Staff DB connection timeout');

      try {
        vi.mocked(getCurrentCitizen).mockRejectedValueOnce(citizenDbErr);
        vi.mocked(getCurrentUser).mockRejectedValueOnce(staffDbErr);

        const res = await authorizeApi('workflow.view');
        expect(res.success).toBe(false);
        if (!res.success) {
          expect(res.response.status).toBe(401);
        }

        expect(warnSpy).toHaveBeenCalledWith(
          '[authorizeApi] Failed to resolve citizen session:',
          citizenDbErr
        );
        expect(warnSpy).toHaveBeenCalledWith(
          '[authorizeApi] Failed to resolve enterprise user session:',
          staffDbErr
        );
      } finally {
        warnSpy.mockRestore();
      }
    });
  });
});
