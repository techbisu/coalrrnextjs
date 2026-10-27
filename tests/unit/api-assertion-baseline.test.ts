// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as postPayroll, GET as getPayrolls } from '@/app/api/payrolls/route';
import { POST as postClaim, GET as getClaims } from '@/app/api/claims/route';
import { POST as postTransition } from '@/app/api/workflow/transition/route';
import { GET as getProposals, POST as postProposal } from '@/app/api/proposals/route';
import { authorizeApi, authorizeModuleApi } from '@/core/authorization/middleware/authorize';
import * as Container from '@/infrastructure/di/Container';
import { Ok, Fail } from '@/core/result/Result';

// ─── Global Mocks ────────────────────────────────────────────────────────────

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn(),
  authorizeModuleApi: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn().mockResolvedValue(null),
}));

// Mock dynamic import for citizen-auth
vi.mock('@/lib/citizen-auth', () => ({
  getCurrentCitizen: vi.fn().mockResolvedValue(null),
}));


vi.mock('@/lib/db', () => ({
  db: {
    form_i_claim: { findMany: vi.fn().mockResolvedValue([]) },
  },
}));

vi.mock('@/infrastructure/di/Container', () => ({
  createPayrollUseCase: { execute: vi.fn() },
  getPayrollsUseCase: { execute: vi.fn() },
  submitClaimUseCase: { execute: vi.fn() },
  getClaimsUseCase: { execute: vi.fn() },
  getProposalsUseCase: { execute: vi.fn() },
  createProposalUseCase: { execute: vi.fn() },
  workflowEngineServer: { attemptTransitionAsync: vi.fn() },
}));

// ─── Assertion Suite ──────────────────────────────────────────────────────────

describe('API Assertion Baseline — Transport & Security Invariants', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Payroll API: POST /api/payrolls', () => {
    it('Assertion: Returns 201 Created on successful UseCase execution', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({ success: true, user: { id: 'user-1' } } as any);
      vi.mocked(Container.createPayrollUseCase.execute).mockResolvedValue(Ok({ id: 'pay-123' } as any));

      const req = new NextRequest('http://localhost/api/payrolls', {
        method: 'POST',
        body: JSON.stringify({
          project_id: 'PROJ-001',
          acq_mode_id: 1,
          multiplication_factor: 1.0,
        }),
      });

      const res = await postPayroll(req);
      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.id).toBe('pay-123');
    });

    it('Assertion: Rejects invalid payloads with 400 and validation message', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({ success: true, user: { id: 'user-1' } } as any);

      const req = new NextRequest('http://localhost/api/payrolls', {
        method: 'POST',
        body: JSON.stringify({
          project_id: '', // Empty ID fails Zod
          acq_mode_id: 1,
        }),
      });

      const res = await postPayroll(req);
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toContain('Validation failed');
    });
  });

  describe('Claims API: GET /api/claims', () => {
    it('Assertion: Requires multi-permission auth check', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({ success: true, user: { id: 'user-1' } } as any);
      vi.mocked(Container.getClaimsUseCase.execute).mockResolvedValue(Ok([]));

      const req = new NextRequest('http://localhost/api/claims', { method: 'GET' });
      const res = await getClaims(req);

      if (res.status === 500) {
        const json = await res.json();
        console.log('Claims API 500 Error:', json);
      }

      expect(res.status).toBe(200);
      expect(authorizeApi).toHaveBeenCalledWith(['claim.view', 'dashboard.view', 'project.view', '*']);
    });
  });


  describe('Workflow API: POST /api/workflow/transition', () => {
    it('Assertion: Delegates to workflowEngineServer with valid payload', async () => {
      vi.mocked(authorizeModuleApi).mockResolvedValue({ success: true, user: { id: 'user-1' } } as any);
      vi.mocked(Container.workflowEngineServer.attemptTransitionAsync).mockResolvedValue(Ok({ transition_id: 'tx-1' } as any));

      const req = new NextRequest('http://localhost/api/workflow/transition', {
        method: 'POST',
        body: JSON.stringify({
          moduleCode: 'M4',
          entityType: 'PROPOSAL',
          entityId: 'ent-1',
          transition: 'Approved',
          comments: 'Looks good',
        }),
      });

      const res = await postTransition(req);
      expect(res.status).toBe(200);
      expect(Container.workflowEngineServer.attemptTransitionAsync).toHaveBeenCalled();
    });
  });

  describe('Proposals API: POST /api/proposals', () => {
    it('Assertion: Returns 201 with proposalId on success', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({ success: true, user: { id: 'user-1' } } as any);
      vi.mocked(Container.createProposalUseCase.execute).mockResolvedValue(Ok({ id: 'prop-456' } as any));

      const req = new NextRequest('http://localhost/api/proposals', {
        method: 'POST',
        body: JSON.stringify({
          proj_cd: 'PROJ-1',
          area_cd: 'AREA-1',
          mine_cd: 'MINE-1',
          proposal_no: 'PROP/2026/001',
          acq_mode_id: 1,
          proposal_type: 'STANDARD_LAP',
          proposal_dt: '2026-10-10',
          purpose_justification: 'Mining expansion project for 2026',
        }),
      });

      const res = await postProposal(req);
      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.proposalId).toBe('prop-456');
    });
  });

  describe('Global Error Handling Assertion', () => {
    it('Assertion: Returns 500 with custom message on unhandled exceptions', async () => {
      vi.mocked(authorizeApi).mockRejectedValue(new Error('Unexpected Crash'));

      const req = new NextRequest('http://localhost/api/payrolls', { method: 'GET' });
      const res = await getPayrolls(req);

      expect(res.status).toBe(500);
      const json = await res.json();
      expect(json.error).toBe('Failed to load payrolls');
    });
  });
});



