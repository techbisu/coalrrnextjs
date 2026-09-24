// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import * as React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useDisbursementActions } from '@/modules/disbursement/hooks/useDisbursementActions'
import * as AuthModule from '@/core/authorization/providers/AuthProvider'
import { toast } from 'sonner'

// Mock sonner toast
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

describe('useDisbursementActions (M8 Action-Route UI Wiring)', () => {
  let queryClient: QueryClient
  let mockUser: any
  let originalFetch: typeof global.fetch

  beforeEach(() => {
    vi.clearAllMocks()
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    })
    mockUser = {
      id: 'usr-fin-001',
      name: 'Finance Officer',
      roles: ['Area Finance Manager'],
      permissions: [
        'disbursement.view',
        'disbursement.create',
        'disbursement.approve',
        'disbursement.approve_finance',
        'disbursement.execute',
        'disbursement.reconcile',
        'disbursement.decrypt_bank',
        'disbursement.annuity.manage',
        'disbursement.tribunal.record',
      ],
    }
    vi.spyOn(AuthModule, 'useAuth').mockImplementation(() => ({
      user: mockUser,
      isLoading: false,
      login: vi.fn(),
      logout: vi.fn(),
    }))

    originalFetch = global.fetch
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  const wrapper = ({ children }: { children: React.ReactNode }) => (
    React.createElement(QueryClientProvider, { client: queryClient }, children)
  )

  describe('RBAC Permission Calculations', () => {
    it('computes full permissions for Area Finance Manager with all M8 permissions', () => {
      const { result } = renderHook(() => useDisbursementActions(), { wrapper })

      expect(result.current.canView).toBe(true)
      expect(result.current.canCreateOrder).toBe(true)
      expect(result.current.canApprove).toBe(true)
      expect(result.current.canExecute).toBe(true)
      expect(result.current.canReconcile).toBe(true)
      expect(result.current.canReverse).toBe(true)
      expect(result.current.canDecryptBank).toBe(true)
      expect(result.current.canManageAnnuity).toBe(true)
      expect(result.current.canTransformTribunal).toBe(true)
    })

    it('grants wildcard permissions when user has * wildcard or Super Administrator role', () => {
      mockUser = {
        id: 'admin-001',
        name: 'Super Admin',
        roles: ['Super Administrator'],
        permissions: ['*'],
      }
      const { result } = renderHook(() => useDisbursementActions(), { wrapper })

      expect(result.current.canView).toBe(true)
      expect(result.current.canApprove).toBe(true)
      expect(result.current.canExecute).toBe(true)
      expect(result.current.canDecryptBank).toBe(true)
      expect(result.current.canTransformTribunal).toBe(true)
    })

    it('restricts execution and approval for read-only / unprivileged users', () => {
      mockUser = {
        id: 'usr-readonly-001',
        name: 'Auditor',
        roles: ['Auditor'],
        permissions: ['disbursement.view'],
      }
      const { result } = renderHook(() => useDisbursementActions(), { wrapper })

      expect(result.current.canView).toBe(true)
      expect(result.current.canCreateOrder).toBe(false)
      expect(result.current.canApprove).toBe(false)
      expect(result.current.canExecute).toBe(false)
      expect(result.current.canReconcile).toBe(false)
      expect(result.current.canReverse).toBe(false)
      expect(result.current.canManageAnnuity).toBe(false)
      expect(result.current.canTransformTribunal).toBe(false)
    })
  })

  describe('API Action Route Wiring', () => {
    it('wires checkConvergenceMutation to POST /api/disbursement/orders/[id]/convergence', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ can_proceed: true, reasons: [] }),
      })
      global.fetch = mockFetch

      const { result } = renderHook(() => useDisbursementActions(), { wrapper })

      await act(async () => {
        await result.current.verifyConvergenceMutation.mutateAsync('ord-123')
      })

      expect(mockFetch).toHaveBeenCalledWith(
        '/api/disbursement/orders/ord-123/convergence',
        expect.objectContaining({ method: 'POST' })
      )
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining('Convergence verified')
      )
    })

    it('wires approveFinanceMutation to POST /api/disbursement/orders/[id]/approve', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ order_id: 'ord-123', status: 'FINANCE_APPROVED' }),
      })
      global.fetch = mockFetch

      const { result } = renderHook(() => useDisbursementActions(), { wrapper })

      await act(async () => {
        await result.current.approveFinanceMutation.mutateAsync({
          orderId: 'ord-123',
          remarks: 'Verified against gazetted award schedule',
        })
      })

      expect(mockFetch).toHaveBeenCalledWith(
        '/api/disbursement/orders/ord-123/approve',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ remarks: 'Verified against gazetted award schedule' }),
        })
      )
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining('approved by Finance')
      )
    })

    it('wires executeRtgsMutation to POST /api/disbursement/orders/[id]/execute', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ order_id: 'ord-123', status: 'EXECUTED', ledger_entry_id: 'ledg-001' }),
      })
      global.fetch = mockFetch

      const { result } = renderHook(() => useDisbursementActions(), { wrapper })

      await act(async () => {
        await result.current.executeRtgsMutation.mutateAsync({
          orderId: 'ord-123',
          urn: 'SBIN202609240001',
          ackFileId: 'doc-ack-1',
        })
      })

      expect(mockFetch).toHaveBeenCalledWith(
        '/api/disbursement/orders/ord-123/execute',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rtgs_urn: 'SBIN202609240001', rtgs_ack_file_id: 'doc-ack-1' }),
        })
      )
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining('Payment executed & Form-D hash-chain entry created')
      )
    })

    it('wires reconcileMutation to POST /api/disbursement/orders/[id]/reconcile', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ order_id: 'ord-123', status: 'RECONCILED' }),
      })
      global.fetch = mockFetch

      const { result } = renderHook(() => useDisbursementActions(), { wrapper })

      await act(async () => {
        await result.current.reconcileMutation.mutateAsync({
          orderId: 'ord-123',
          scrollRef: 'SCROLL/2026/09/88',
        })
      })

      expect(mockFetch).toHaveBeenCalledWith(
        '/api/disbursement/orders/ord-123/reconcile',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bank_scroll_ref: 'SCROLL/2026/09/88' }),
        })
      )
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining('Disbursement order reconciled')
      )
    })

    it('wires reverseLedgerMutation to POST /api/disbursement/orders/[id]/reverse', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ reversal_entry_id: 'rev-001' }),
      })
      global.fetch = mockFetch

      const { result } = renderHook(() => useDisbursementActions(), { wrapper })

      await act(async () => {
        await result.current.reverseLedgerMutation.mutateAsync({
          entryId: 'ledg-001',
          reason: 'Duplicate RTGS scroll debit confirmed by nodal bank',
        })
      })

      expect(mockFetch).toHaveBeenCalledWith(
        '/api/disbursement/orders/ledg-001/reverse',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            entry_id: 'ledg-001',
            reversal_reason: 'Duplicate RTGS scroll debit confirmed by nodal bank',
          }),
        })
      )
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining('Cryptographic reversal entry appended')
      )
    })

    it('wires decryptBankMutation to POST /api/disbursement/orders/[id]/decrypt-bank', async () => {
      const bankData = {
        account_number: '123456789012',
        ifsc: 'SBIN0001234',
        bank_name: 'State Bank of India',
        branch: 'Asansol Main',
      }
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => bankData,
      })
      global.fetch = mockFetch

      const { result } = renderHook(() => useDisbursementActions(), { wrapper })

      let decryptedRes: any
      await act(async () => {
        decryptedRes = await result.current.decryptBankMutation.mutateAsync('ord-123')
      })

      expect(mockFetch).toHaveBeenCalledWith(
        '/api/disbursement/orders/ord-123/decrypt-bank',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        })
      )
      expect(decryptedRes).toEqual(bankData)
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining('Bank credentials decrypted')
      )
    })

    it('wires transformTribunalMutation to POST /api/disbursement/orders/[id]/transform-tribunal', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ order_id: 'ord-123', order_type: 'TRIBUNAL_DEPOSIT' }),
      })
      global.fetch = mockFetch

      const { result } = renderHook(() => useDisbursementActions(), { wrapper })

      await act(async () => {
        await result.current.transformTribunalMutation.mutateAsync({
          orderId: 'ord-123',
          courtId: '00000000-0000-0000-0000-000000000001',
          reason: 'Disputed title under RFCTLARR §77',
        })
      })

      expect(mockFetch).toHaveBeenCalledWith(
        '/api/disbursement/orders/ord-123/transform-tribunal',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            court_id: '00000000-0000-0000-0000-000000000001',
            reason: 'Disputed title under RFCTLARR §77',
          }),
        })
      )
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining('Order transformed into Tribunal Court Deposit')
      )
    })

    it('wires createOrderMutation to POST /api/disbursement/orders', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ order_id: 'new-ord-999' }),
      })
      global.fetch = mockFetch

      const { result } = renderHook(() => useDisbursementActions(), { wrapper })

      await act(async () => {
        await result.current.createOrderMutation.mutateAsync({
          proposal_id: '00000000-0000-0000-0000-000000000010',
          order_type: 'LAND_COMPENSATION' as any,
          payee_type: 'INDIVIDUAL' as any,
          total_amount: 250000,
        })
      })

      expect(mockFetch).toHaveBeenCalledWith(
        '/api/disbursement/orders',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        })
      )
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining('payment order created successfully')
      )
    })

    it('wires sweepAnnuitiesMutation to POST /api/disbursement/annuity/sweep', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ installments_processed: 12, orders_created: ['ord-1'] }),
      })
      global.fetch = mockFetch

      const { result } = renderHook(() => useDisbursementActions(), { wrapper })

      await act(async () => {
        await result.current.sweepAnnuitiesMutation.mutateAsync('prop-123')
      })

      expect(mockFetch).toHaveBeenCalledWith(
        '/api/disbursement/annuity/sweep',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ proposal_id: 'prop-123' }),
        })
      )
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining('Sweep completed: 12 installments processed')
      )
    })

    it('handles API error responses gracefully and triggers error toast', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: false,
        json: async () => ({ error: 'Invalid RTGS reference format' }),
      })
      global.fetch = mockFetch

      const { result } = renderHook(() => useDisbursementActions(), { wrapper })

      await act(async () => {
        try {
          await result.current.executeRtgsMutation.mutateAsync({
            orderId: 'ord-123',
            urn: 'INVALID',
          })
        } catch {}
      })

      expect(toast.error).toHaveBeenCalledWith('Invalid RTGS reference format')
    })
  })
})
