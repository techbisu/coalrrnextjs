import * as React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { PayrollValuationsTab } from '@/modules/payrolls/components/tabs/PayrollValuationsTab'
import { PayrollAntiDupTab } from '@/modules/payrolls/components/tabs/PayrollAntiDupTab'
import {
  CreatePayrollSchema,
  AddPayrollLineSchema,
} from '@/shared/schemas/compensation-payroll.schema'

// Mock next-intl / localization
vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (key: string, fallbackOrVars?: any, fallbackStr?: string) => {
    let str = typeof fallbackOrVars === 'string' ? fallbackOrVars : (typeof fallbackStr === 'string' ? fallbackStr : key)
    const vars = typeof fallbackOrVars === 'object' && fallbackOrVars !== null ? fallbackOrVars : undefined
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        str = str.replace(`{${k}}`, String(v))
      }
    }
    return str
  },
}))

// Mock fetch for entity files and mutations
global.fetch = vi.fn().mockImplementation(async (url: string) => {
  if (url.includes('/api/files/entity')) {
    return {
      ok: true,
      json: async () => ({ data: [] }),
    }
  }
  return {
    ok: true,
    json: async () => ({}),
  }
}) as any

function renderWithQueryClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  })
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>)
}

describe('Module 4: Compensation Payroll UI Components & Interaction Verification', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('1. PayrollValuationsTab (₹0.00-Tolerance Reconciliation)', () => {
    it('displays Reconciled banner when sum of payee lines strictly matches batch header award', () => {
      const payroll = {
        id: 'payroll-001',
        payroll_code: 'PAY-2026-001',
        state: 'Drafting',
        total_award: '1500000.00',
        landowner_count: 2,
        lines: [
          {
            id: 'line-1',
            landowner_name: 'Amit Kumar',
            land_value: '700000.00',
            asset_value: '50000.00',
            solatium_amount: '200000.00',
            escalation_amount: '50000.00',
            total_award: '1000000.00',
          },
          {
            id: 'line-2',
            landowner_name: 'Sunita Devi',
            land_value: '350000.00',
            asset_value: '25000.00',
            solatium_amount: '100000.00',
            escalation_amount: '25000.00',
            total_award: '500000.00',
          },
        ],
      }

      renderWithQueryClient(<PayrollValuationsTab payroll={payroll} />)

      // Title & Delta
      expect(screen.getByText('₹0.00-Tolerance Valuation Reconciled')).toBeInTheDocument()
      expect(screen.getByText('₹0.00')).toBeInTheDocument()
      expect(screen.getByText('Line Items Count:')).toBeInTheDocument()
      expect(screen.getByText('2 / 2')).toBeInTheDocument()
    })

    it('displays Pending/Mismatched warning banner with exact delta when sum of lines diverges from header', () => {
      const payroll = {
        id: 'payroll-002',
        payroll_code: 'PAY-2026-002',
        state: 'Drafting',
        total_award: '2000000.00',
        landowner_count: 2,
        lines: [
          {
            id: 'line-1',
            landowner_name: 'Amit Kumar',
            land_value: '700000.00',
            asset_value: '50000.00',
            solatium_amount: '200000.00',
            escalation_amount: '50000.00',
            total_award: '1000000.00',
          },
        ],
      }

      renderWithQueryClient(<PayrollValuationsTab payroll={payroll} />)

      expect(screen.getByText('Valuation Reconciliation Pending or Incomplete')).toBeInTheDocument()
      expect(screen.getByText('₹1000000.00')).toBeInTheDocument()
      expect(screen.getByText('1 / 2')).toBeInTheDocument()
    })
  })

  describe('2. PayrollAntiDupTab (4-Signature Sequential Ceremony)', () => {
    it('enables Surveyor signature in Drafting state when no signatures exist, locking subsequent roles', () => {
      const payroll = {
        id: 'payroll-001',
        payroll_code: 'PAY-2026-001',
        state: 'Drafting',
        meta: JSON.stringify({ anti_duplication_signatures: [] }),
      }

      renderWithQueryClient(<PayrollAntiDupTab payroll={payroll} />)

      expect(screen.getByText('0 of 4 Signatures')).toBeInTheDocument()

      // The 4 roles are rendered
      expect(screen.getByText('Unit Surveyor')).toBeInTheDocument()
      expect(screen.getByText('Land Dealing Official')).toBeInTheDocument()
      expect(screen.getByText('Mine Manager')).toBeInTheDocument()
      expect(screen.getByText('Project Officer / Agent')).toBeInTheDocument()

      // 4 buttons exist: Surveyor is ENABLED, subsequent 3 are DISABLED
      const signButtons = screen.getAllByRole('button', { name: /Sign & Certify/i })
      expect(signButtons).toHaveLength(4)
      expect(signButtons[0]).toBeEnabled()
      expect(signButtons[1]).toBeDisabled()
      expect(signButtons[2]).toBeDisabled()
      expect(signButtons[3]).toBeDisabled()
    })

    it('unlocks Land Dealing Official once Surveyor has signed', () => {
      const payroll = {
        id: 'payroll-001',
        payroll_code: 'PAY-2026-001',
        state: 'Drafting',
        meta: JSON.stringify({
          anti_duplication_signatures: [
            {
              role: 'SURVEYOR',
              signed_by: 'Officer Ramesh',
              signed_at: new Date().toISOString(),
            },
          ],
        }),
      }

      renderWithQueryClient(<PayrollAntiDupTab payroll={payroll} />)

      expect(screen.getByText('1 of 4 Signatures')).toBeInTheDocument()
      expect(screen.getByText('Certified')).toBeInTheDocument()

      // 3 buttons remain: Land Dealing Official is now ENABLED, remaining 2 are DISABLED
      const signButtons = screen.getAllByRole('button', { name: /Sign & Certify/i })
      expect(signButtons).toHaveLength(3)
      expect(signButtons[0]).toBeEnabled() // Land Dealing Official
      expect(signButtons[1]).toBeDisabled() // Mine Manager
      expect(signButtons[2]).toBeDisabled() // Project Officer
    })

    it('locks all signatures when payroll state has advanced beyond Drafting', () => {
      const payroll = {
        id: 'payroll-001',
        payroll_code: 'PAY-2026-001',
        state: 'AreaVetting',
        meta: JSON.stringify({ anti_duplication_signatures: [] }),
      }

      renderWithQueryClient(<PayrollAntiDupTab payroll={payroll} />)

      // All 4 buttons must be strictly disabled outside Drafting state
      const signButtons = screen.getAllByRole('button', { name: /Sign & Certify/i })
      expect(signButtons).toHaveLength(4)
      signButtons.forEach((btn) => {
        expect(btn).toBeDisabled()
      })
    })
  })

  describe('3. Form Validation Integrity (CreatePayrollSchema & AddPayrollLineSchema)', () => {
    it('rejects payroll creation when multiplication factor is outside [1.0, 2.0]', () => {
      const invalidLow = CreatePayrollSchema.safeParse({
        project_id: 'PRJ_001',
        acq_mode_id: 1,
        multiplication_factor: 0.8,
      })
      expect(invalidLow.success).toBe(false)

      const invalidHigh = CreatePayrollSchema.safeParse({
        project_id: 'PRJ_001',
        acq_mode_id: 1,
        multiplication_factor: 2.5,
      })
      expect(invalidHigh.success).toBe(false)

      const valid = CreatePayrollSchema.safeParse({
        project_id: 'PRJ_001',
        acq_mode_id: 1,
        multiplication_factor: 1.25,
      })
      expect(valid.success).toBe(true)
    })

    it('allows standalone payroll lines where share_reg_id is null/omitted', () => {
      const standaloneLine = AddPayrollLineSchema.safeParse({
        payroll_id: 'pay-001',
        owner_id: 'OWNER_LOCAL_001',
        landowner_name: 'Gopal Soren',
        plot_no: 'Plot 45/2',
        base_market_value: 500000,
        asset_value: 20000,
        own_share_acres: 0.5,
      })
      expect(standaloneLine.success).toBe(true)
      if (standaloneLine.success) {
        expect(standaloneLine.data.share_reg_id).toBeUndefined()
        expect(standaloneLine.data.own_share_acres).toBe(0.5)
      }
    })

    it('strictly requires positive own_share_acres in AddPayrollLineSchema', () => {
      const zeroAcres = AddPayrollLineSchema.safeParse({
        payroll_id: 'pay-001',
        owner_id: 'OWNER_001',
        plot_no: 'Plot 45',
        base_market_value: 100000,
        own_share_acres: 0,
      })
      expect(zeroAcres.success).toBe(false)

      const negativeAcres = AddPayrollLineSchema.safeParse({
        payroll_id: 'pay-001',
        owner_id: 'OWNER_001',
        plot_no: 'Plot 45',
        base_market_value: 100000,
        own_share_acres: -0.2,
      })
      expect(negativeAcres.success).toBe(false)
    })
  })
})
