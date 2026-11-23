import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { PATCH } from '@/app/api/payrolls/[id]/route'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { addPayrollLineUseCase } from '@/infrastructure/di/Container'
import { Ok, Fail } from '@/core/result/Result'

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn(),
}))

vi.mock('@/infrastructure/di/Container', () => ({
  payrollQueryService: { getPayrollById: vi.fn() },
  updatePayrollFactorUseCase: { execute: vi.fn() },
  addPayrollLineUseCase: { execute: vi.fn() },
  signAntiDuplicationCertUseCase: { execute: vi.fn() },
  publishAwardUseCase: { execute: vi.fn() },
}))

describe('PATCH /api/payrolls/[id] (Payee Addition & Proposal Linking)', () => {
  const payrollId = 'pay-standalone-001'

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(authorizeApi).mockResolvedValue({
      success: true,
      user: { id: 1, roles: ['Admin'] } as any,
    })
  })

  it('rejects with 400 and lists missing fields when required statutory inputs are missing', async () => {
    const req = new NextRequest(`http://localhost:3000/api/payrolls/${payrollId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        action: 'add_line',
        // Missing owner_id, plot_no, base_market_value, own_share_acres
      }),
    })

    const res = await PATCH(req, { params: Promise.resolve({ id: payrollId }) })
    expect(res.status).toBe(400)
    const json = await res.json()
    expect(json.error).toContain('Missing required payee fields: owner_id, plot_no, base_market_value, own_share_acres (> 0)')
    expect(addPayrollLineUseCase.execute).not.toHaveBeenCalled()
  })

  it('allows manual payee addition without share_reg_id (standalone batch or manual payee)', async () => {
    const mockCreatedLine = {
      id: 'line-1',
      payroll_id: payrollId,
      owner_id: 'OWNER_TEST_101',
      plot_no: 'Plot 101/A',
      land_value: '1000000.00',
      total_award: '2520000.00',
      own_share_acres: 0.5,
      share_reg_id: null,
    }

    vi.mocked(addPayrollLineUseCase.execute).mockResolvedValue(Ok(mockCreatedLine as any))

    const req = new NextRequest(`http://localhost:3000/api/payrolls/${payrollId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        action: 'add_line',
        owner_id: 'OWNER_TEST_101',
        plot_no: 'Plot 101/A',
        base_market_value: 1000000,
        own_share_acres: 0.5,
        // Notice share_reg_id is omitted / not provided
      }),
    })

    const res = await PATCH(req, { params: Promise.resolve({ id: payrollId }) })
    expect(res.status).toBe(201)
    const json = await res.json()
    expect(json.id).toBe('line-1')
    expect(json.total_award).toBe('2520000.00')

    expect(addPayrollLineUseCase.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        payroll_id: payrollId,
        owner_id: 'OWNER_TEST_101',
        plot_no: 'Plot 101/A',
        base_market_value: 1000000,
        own_share_acres: 0.5,
        share_reg_id: undefined,
      })
    )
  })

  it('passes share_reg_id through when provided from Share Register picker', async () => {
    const mockCreatedLine = {
      id: 'line-2',
      payroll_id: payrollId,
      owner_id: 'OWNER_REG_202',
      plot_no: 'Plot 202',
      land_value: '500000.00',
      total_award: '1260000.00',
      own_share_acres: 0.25,
      share_reg_id: 'SR-REGISTER-UUID-202',
    }

    vi.mocked(addPayrollLineUseCase.execute).mockResolvedValue(Ok(mockCreatedLine as any))

    const req = new NextRequest(`http://localhost:3000/api/payrolls/${payrollId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        action: 'add_line',
        owner_id: 'OWNER_REG_202',
        plot_no: 'Plot 202',
        base_market_value: 500000,
        own_share_acres: 0.25,
        share_reg_id: 'SR-REGISTER-UUID-202',
      }),
    })

    const res = await PATCH(req, { params: Promise.resolve({ id: payrollId }) })
    expect(res.status).toBe(201)
    const json = await res.json()
    expect(json.id).toBe('line-2')

    expect(addPayrollLineUseCase.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        payroll_id: payrollId,
        share_reg_id: 'SR-REGISTER-UUID-202',
      })
    )
  })
})
