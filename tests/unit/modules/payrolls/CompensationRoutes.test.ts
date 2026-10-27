import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as calculateCompensationHandler } from '@/app/api/payrolls/compensation/route';
import { GET as getCompensationHandler } from '@/app/api/payrolls/compensation/[proposal_id]/route';
import { POST as generateAwardHandler } from '@/app/api/payrolls/compensation/[proposal_id]/award/route';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import {
  calculateProposalCompensationUseCase,
  generateFormXXIIAwardUseCase,
  payrollsRepository,
} from '@/infrastructure/di/Container';
import { Ok, Fail } from '@/core/result/Result';

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn(),
}));

vi.mock('@/infrastructure/di/Container', () => ({
  calculateProposalCompensationUseCase: { execute: vi.fn() },
  generateFormXXIIAwardUseCase: { execute: vi.fn() },
  payrollsRepository: {
    findPayrollByProposalId: vi.fn(),
  },
}));

describe('Compensation Payroll & Form-XXII API Routes (M4 Wave 1)', () => {
  const proposalId = '11111111-2222-4333-8444-555555555555';
  const mockUser = { user_id: 'officer-test-1', roles: ['Land Officer'] };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('POST /api/payrolls/compensation', () => {
    it('returns 403 when unauthorized', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: false,
        response: new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 }) as any,
      });

      const req = new NextRequest('http://localhost:3000/api/payrolls/compensation', {
        method: 'POST',
        body: JSON.stringify({ proposal_id: proposalId }),
      });

      const res = await calculateCompensationHandler(req);
      expect(res.status).toBe(403);
    });

    it('returns 400 on invalid UUID', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: true,
        user: mockUser as any,
      });

      const req = new NextRequest('http://localhost:3000/api/payrolls/compensation', {
        method: 'POST',
        body: JSON.stringify({ proposal_id: 'invalid-uuid' }),
      });

      const res = await calculateCompensationHandler(req);
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toContain('Validation failed');
    });

    it('returns 200 with calculated payroll lines when authorized', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: true,
        user: mockUser as any,
      });

      const mockPayroll = {
        id: 'payroll-101',
        proposal_id: proposalId,
        total_award: '2500000.00',
        landowner_count: 3,
        compensation_payroll_line: [{ id: 'line-1', total_award: '2500000.00' }],
      };

      vi.mocked(calculateProposalCompensationUseCase.execute).mockResolvedValue(Ok(mockPayroll as any));

      const req = new NextRequest('http://localhost:3000/api/payrolls/compensation', {
        method: 'POST',
        body: JSON.stringify({ proposal_id: proposalId }),
      });

      const res = await calculateCompensationHandler(req);
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.id).toBe('payroll-101');
      expect(json.total_award).toBe('2500000.00');
    });
  });

  describe('GET /api/payrolls/compensation/[proposal_id]', () => {
    it('returns 404 when compensation payroll does not exist for proposal', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: true,
        user: mockUser as any,
      });

      vi.mocked(payrollsRepository.findPayrollByProposalId).mockResolvedValue(null);

      const req = new NextRequest(`http://localhost:3000/api/payrolls/compensation/${proposalId}`);
      const res = await getCompensationHandler(req, { params: Promise.resolve({ proposal_id: proposalId }) });

      expect(res.status).toBe(404);
      const json = await res.json();
      expect(json.error).toContain('not found');
    });

    it('returns 200 with payroll summary and lines', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: true,
        user: mockUser as any,
      });

      const mockPayroll = {
        id: 'payroll-101',
        payroll_code: 'PAY-101',
        proposal_id: proposalId,
        project_id: 'PROJ-NK',
        acq_mode_id: 1,
        award_no: 'AWD/PROJ-NK/2026/00001',
        state: 'AwardPublished',
        landowner_count: 2,
        total_award: '5000000.00',
        multiplication_factor: '1.0000',
        is_s14_agreed: false,
        compensation_payroll_line: [
          { id: 'l1', landowner_name: 'Owner 1', total_award: '2500000.00' },
          { id: 'l2', landowner_name: 'Owner 2', total_award: '2500000.00' },
        ],
      };

      vi.mocked(payrollsRepository.findPayrollByProposalId).mockResolvedValue(mockPayroll as any);

      const req = new NextRequest(`http://localhost:3000/api/payrolls/compensation/${proposalId}`);
      const res = await getCompensationHandler(req, { params: Promise.resolve({ proposal_id: proposalId }) });

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.payroll.id).toBe('payroll-101');
      expect(json.lines).toHaveLength(2);
      expect(json.summary.total_award).toBe('5000000.00');
    });
  });

  describe('POST /api/payrolls/compensation/[proposal_id]/award', () => {
    it('returns 200 and publishes Form-XXII statutory award', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: true,
        user: mockUser as any,
      });

      const mockAwardResult = {
        payroll_id: 'payroll-101',
        proposal_id: proposalId,
        award_no: 'AWD/PROJ-NK/2026/00001',
        state: 'AwardPublished',
        total_award: '5000000.00',
        landowner_count: 2,
        file_id: 'file-form-xxii-101',
        file_name: 'FORM_XXII_AWARD.docx',
        compiled_data: {},
      };

      vi.mocked(generateFormXXIIAwardUseCase.execute).mockResolvedValue(Ok(mockAwardResult));

      const req = new NextRequest(`http://localhost:3000/api/payrolls/compensation/${proposalId}/award`, {
        method: 'POST',
        body: JSON.stringify({
          comments: 'Statutory Form-XXII published for proposal',
        }),
      });

      const res = await generateAwardHandler(req, { params: Promise.resolve({ proposal_id: proposalId }) });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.award_no).toBe('AWD/PROJ-NK/2026/00001');
      expect(json.file_id).toBe('file-form-xxii-101');
      expect(json.state).toBe('AwardPublished');
    });

    it('returns 404 when proposal not found during award generation', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: true,
        user: mockUser as any,
      });

      vi.mocked(generateFormXXIIAwardUseCase.execute).mockResolvedValue(Fail('Proposal not found'));

      const req = new NextRequest(`http://localhost:3000/api/payrolls/compensation/${proposalId}/award`, {
        method: 'POST',
        body: JSON.stringify({}),
      });

      const res = await generateAwardHandler(req, { params: Promise.resolve({ proposal_id: proposalId }) });
      expect(res.status).toBe(404);
    });
  });
});
