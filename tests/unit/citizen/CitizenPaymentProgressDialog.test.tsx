import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  CitizenPaymentProgressDialog,
  PaymentStatusBadge,
  DISBURSEMENT_STATE_META,
  type CitizenPaymentStatus,
} from '@/app/citizen/components/CitizenPaymentProgressDialog'
import { ClaimStatusBadge } from '@/shared/components/coalrr/claims/ClaimStatusBadge'
import type { Claim } from '@/shared/components/coalrr/claims/ClaimTypes'

vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (key: string, defaultVal?: string) => defaultVal || key,
}))

describe('Citizen Payment Progress (§3.5 Payment Invisibility)', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    vi.clearAllMocks()
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
      },
    })
  })

  afterEach(() => {
    queryClient.clear()
  })

  describe('DISBURSEMENT_STATE_META', () => {
    it('defines all 5 lifecycle statuses with steps and descriptions', () => {
      const keys = ['PENDING', 'APPROVED', 'RELEASED', 'SETTLED', 'PAID'] as const
      for (const k of keys) {
        expect(DISBURSEMENT_STATE_META[k]).toBeDefined()
        expect(DISBURSEMENT_STATE_META[k].label).toBeTruthy()
        expect(DISBURSEMENT_STATE_META[k].description).toBeTruthy()
        expect(DISBURSEMENT_STATE_META[k].step).toBeGreaterThanOrEqual(1)
        expect(DISBURSEMENT_STATE_META[k].step).toBeLessThanOrEqual(4)
      }

      expect(DISBURSEMENT_STATE_META.PENDING.step).toBe(1)
      expect(DISBURSEMENT_STATE_META.APPROVED.step).toBe(2)
      expect(DISBURSEMENT_STATE_META.RELEASED.step).toBe(3)
      expect(DISBURSEMENT_STATE_META.SETTLED.step).toBe(4)
      expect(DISBURSEMENT_STATE_META.PAID.step).toBe(4)
    })
  })

  describe('PaymentStatusBadge', () => {
    it('renders appropriate label for each status', () => {
      const { rerender } = render(<PaymentStatusBadge status="PAID" />)
      expect(screen.getByText('Compensation Disbursed')).toBeDefined()

      rerender(<PaymentStatusBadge status="SETTLED" />)
      expect(screen.getByText('Payment Settled')).toBeDefined()

      rerender(<PaymentStatusBadge status="RELEASED" />)
      expect(screen.getByText('Payment Released')).toBeDefined()

      rerender(<PaymentStatusBadge status="APPROVED" />)
      expect(screen.getByText('Payment Approved')).toBeDefined()

      rerender(<PaymentStatusBadge status="PENDING" />)
      expect(screen.getByText('Payment In Process')).toBeDefined()
    })

    it('triggers onClick handler when clicked', () => {
      const handleClick = vi.fn()
      render(<PaymentStatusBadge status="PAID" onClick={handleClick} />)

      const btn = screen.getByRole('button')
      fireEvent.click(btn)
      expect(handleClick).toHaveBeenCalledTimes(1)
    })
  })

  describe('ClaimStatusBadge payment integration', () => {
    const mockClaim: Claim = {
      id: 'claim-1',
      claim_code: 'CLM-001',
      claimant_name: 'Sukumar Roy',
      state: 'APPROVED',
      ecl_approval_status: 'APPROVED',
      signed_form_i_doc_id: 'doc-signed-1',
      submitted_at: '2026-01-01T00:00:00Z',
      transparency_window_ends_at: '2026-01-22T00:00:00Z',
      daysRemaining: 0,
      entry_ts: '2026-01-01T00:00:00Z',
      plot_count: 1,
      own_share_acres: 2.0,
      plot_id: 'p-1',
      plot_number: '12',
      mouza: 'Kottadih',
      land_type: 'Agricultural',
      opted_monetary_in_lieu_of_employment: false,
    }

    it('displays COMPENSATION PAID when disbursement_status is PAID', () => {
      render(
        <ClaimStatusBadge
          claim={mockClaim}
          paymentStatus={{ disbursement_status: 'PAID', total_award: 1250000 }}
        />
      )
      expect(screen.getByText(/COMPENSATION PAID/i)).toBeDefined()
    })

    it('displays PAYMENT SETTLED when disbursement_status is SETTLED', () => {
      render(
        <ClaimStatusBadge
          claim={mockClaim}
          paymentStatus={{ disbursement_status: 'SETTLED', total_award: 1250000 }}
        />
      )
      expect(screen.getByText(/PAYMENT SETTLED/i)).toBeDefined()
    })

    it('displays PAYMENT RELEASED when disbursement_status is RELEASED', () => {
      render(
        <ClaimStatusBadge
          claim={mockClaim}
          paymentStatus={{ disbursement_status: 'RELEASED', total_award: 1250000 }}
        />
      )
      expect(screen.getByText(/PAYMENT RELEASED/i)).toBeDefined()
    })

    it('displays PAYMENT APPROVED when disbursement_status is APPROVED', () => {
      render(
        <ClaimStatusBadge
          claim={mockClaim}
          paymentStatus={{ disbursement_status: 'APPROVED', total_award: 1250000 }}
        />
      )
      expect(screen.getByText(/PAYMENT APPROVED/i)).toBeDefined()
    })

    it('falls back to standard FORM I APPROVED when paymentStatus is null', () => {
      render(<ClaimStatusBadge claim={mockClaim} paymentStatus={null} />)
      expect(screen.getByText(/FORM I APPROVED/i)).toBeDefined()
    })
  })

  describe('CitizenPaymentProgressDialog', () => {
    const mockClaims: Claim[] = [
      {
        id: 'claim-101',
        claim_code: 'CLM-ECL-101',
        claimant_name: 'Ananda Soren',
        state: 'APPROVED',
        ecl_approval_status: 'APPROVED',
        bank_name: 'State Bank of India',
        bank_account_number: '123456789012',
        bank_ifsc: 'SBIN0001234',
        submitted_at: '2026-01-01T00:00:00Z',
        transparency_window_ends_at: '2026-01-22T00:00:00Z',
        daysRemaining: 0,
        entry_ts: '2026-01-01T00:00:00Z',
        plot_count: 1,
        own_share_acres: 1.5,
        plot_id: 'plt-1',
        plot_number: '101',
        mouza: 'Chora',
        land_type: 'Dhani',
        opted_monetary_in_lieu_of_employment: false,
      },
      {
        id: 'claim-102',
        claim_code: 'CLM-ECL-102',
        claimant_name: 'Ananda Soren',
        state: 'APPROVED',
        ecl_approval_status: 'APPROVED',
        bank_name: 'Punjab National Bank',
        bank_account_number: '987654321098',
        bank_ifsc: 'PUNB0005678',
        submitted_at: '2026-01-02T00:00:00Z',
        transparency_window_ends_at: '2026-01-23T00:00:00Z',
        daysRemaining: 0,
        entry_ts: '2026-01-02T00:00:00Z',
        plot_count: 2,
        own_share_acres: 2.1,
        plot_id: 'plt-2',
        plot_number: '102',
        mouza: 'Chora',
        land_type: 'Baid',
        opted_monetary_in_lieu_of_employment: false,
      },
    ]

    const mockPaymentStatuses: CitizenPaymentStatus[] = [
      {
        claim_id: 'claim-101',
        claim_code: 'CLM-ECL-101',
        total_award: 1850000,
        disbursement_status: 'PAID',
        release_date: '2026-02-15T10:00:00.000Z',
        settlement_date: '2026-02-16T14:30:00.000Z',
        bank_name: 'State Bank of India',
        account_number_mask: '•••• 9012',
        ifsc: 'SBIN0001234',
        reference_number: 'CMS-RTGS-998877',
      },
      {
        claim_id: 'claim-102',
        claim_code: 'CLM-ECL-102',
        total_award: 920000,
        disbursement_status: 'RELEASED',
        release_date: '2026-02-18T11:00:00.000Z',
        settlement_date: null,
        bank_name: 'Punjab National Bank',
        account_number_mask: '•••• 1098',
        ifsc: 'PUNB0005678',
        reference_number: 'DO-2026-088',
      },
    ]

    it('renders net award, status, and transaction details', () => {
      render(
        <QueryClientProvider client={queryClient}>
          <CitizenPaymentProgressDialog
            open={true}
            onOpenChange={vi.fn()}
            claims={mockClaims}
            initialClaimId="claim-101"
            paymentStatuses={mockPaymentStatuses}
          />
        </QueryClientProvider>
      )

      // Award formatted amount
      expect(screen.getByText(/18,50,000\.00/)).toBeDefined()
      expect(screen.getByText('Compensation Payment Progress')).toBeDefined()

      // Transaction details
      expect(screen.getAllByText('CMS-RTGS-998877').length).toBeGreaterThanOrEqual(1)
      expect(screen.getByText('State Bank of India')).toBeDefined()
      expect(screen.getByText('•••• 9012')).toBeDefined()
      expect(screen.getByText('SBIN0001234')).toBeDefined()

      // Stepper labels
      expect(screen.getByText(/1\. Verified & Sanctioned/i)).toBeDefined()
      expect(screen.getByText(/2\. Order Approved/i)).toBeDefined()
      expect(screen.getByText(/3\. RTGS Released/i)).toBeDefined()
      expect(screen.getByText(/4\. Bank Credited/i)).toBeDefined()
    })

    it('switches claim when multi-claim tabs are clicked', () => {
      render(
        <QueryClientProvider client={queryClient}>
          <CitizenPaymentProgressDialog
            open={true}
            onOpenChange={vi.fn()}
            claims={mockClaims}
            initialClaimId="claim-101"
            paymentStatuses={mockPaymentStatuses}
          />
        </QueryClientProvider>
      )

      expect(screen.getByText(/18,50,000\.00/)).toBeDefined()

      // Switch to claim 102
      const claim102Tab = screen.getByText('CLM-ECL-102')
      fireEvent.click(claim102Tab)

      expect(screen.getByText(/9,20,000\.00/)).toBeDefined()
      expect(screen.getAllByText('DO-2026-088').length).toBeGreaterThanOrEqual(1)
      expect(screen.getByText('Punjab National Bank')).toBeDefined()
      expect(screen.getByText('•••• 1098')).toBeDefined()
    })
  })
})
