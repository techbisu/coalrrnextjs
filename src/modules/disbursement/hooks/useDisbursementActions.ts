'use client'

import * as React from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useAuth } from '@/core/authorization/providers/AuthProvider'
import { hasAnyRole, hasPermission as checkAuthPermission } from '@/core/authorization/utils/auth-user-guards'
import type { BankDetails } from '@/modules/disbursement/services/DisbursementSecurityService'
import type { CreateDisbursementOrderInput } from '@/shared/schemas/disbursement.schema'

export interface UseDisbursementActionsOptions {
  onSuccess?: () => void
  refetchOrders?: () => void
  refetchLedger?: () => void
  refetchChain?: () => void
  refetchAnnuities?: () => void
}

export function useDisbursementActions(options: UseDisbursementActionsOptions = {}) {
  const { user } = useAuth()
  const queryClient = useQueryClient()

  // ─── RBAC Permissions Computation ──────────────────────────────────────────
  const permissions = React.useMemo(() => user?.permissions || [], [user?.permissions])
  const roles = React.useMemo(() => user?.roles || [], [user?.roles])

  const isFinanceOfficer = React.useMemo(
    () => hasAnyRole(user, ['Area Finance Manager', 'Super Administrator']),
    [user]
  )

  const hasPermission = React.useCallback(
    (perm: string) => {
      if (!user) return false
      return checkAuthPermission(user, perm)
    },
    [user]
  )

  const canView = hasPermission('disbursement.view')
  const canCreateOrder = hasPermission('disbursement.create')
  const canApprove =
    hasPermission('disbursement.approve') ||
    hasPermission('disbursement.approve_finance')
  const canExecute = hasPermission('disbursement.execute')
  const canReconcile = hasPermission('disbursement.reconcile')
  const canReverse =
    hasPermission('disbursement.reverse') ||
    hasPermission('disbursement.approve_finance')
  const canDecryptBank = hasPermission('disbursement.decrypt_bank')
  const canManageAnnuity = hasPermission('disbursement.annuity.manage')
  const canTransformTribunal = hasPermission('disbursement.tribunal.record')
  const canExport =
    hasPermission('disbursement.export') ||
    hasPermission('disbursement.view')
  const canRelease =
    hasPermission('disbursement.release') ||
    hasPermission('disbursement.execute') ||
    hasPermission('disbursement.approve_finance')
  const canSettle =
    hasPermission('disbursement.settle') ||
    hasPermission('disbursement.execute')

  // Helper to refresh all queries
  const refreshAll = React.useCallback(() => {
    options.refetchOrders?.()
    options.refetchLedger?.()
    options.refetchChain?.()
    options.refetchAnnuities?.()
    queryClient.invalidateQueries({ queryKey: ['disbursement-orders'] })
    queryClient.invalidateQueries({ queryKey: ['disbursement-ledger'] })
    queryClient.invalidateQueries({ queryKey: ['disbursement-chain-verify'] })
    queryClient.invalidateQueries({ queryKey: ['disbursement-annuities'] })
  }, [options, queryClient])

  // Helper to extract API error messages
  const parseApiError = async (res: Response, defaultMessage: string) => {
    try {
      const json = await res.json()
      return json.error || json.message || defaultMessage
    } catch {
      return defaultMessage
    }
  }

  // ─── Mutations ─────────────────────────────────────────────────────────────

  // 1. Check Convergence Gate (CL-1.1)
  const verifyConvergenceMutation = useMutation({
    mutationFn: async (orderId: string) => {
      const res = await fetch(`/api/disbursement/orders/${encodeURIComponent(orderId)}/convergence`, {
        method: 'POST',
      })
      if (!res.ok) {
        throw new Error(await parseApiError(res, 'Convergence check failed'))
      }
      return res.json()
    },
    onSuccess: (data) => {
      if (data.can_proceed) {
        toast.success('Convergence verified! Order is ready for Finance approval.')
      } else {
        const failureList = Array.isArray(data.reasons) ? data.reasons.join(', ') : 'Checks failed'
        toast.error(`Convergence gate flagged issues: ${failureList}`)
      }
      options.refetchOrders?.()
      queryClient.invalidateQueries({ queryKey: ['disbursement-orders'] })
    },
    onError: (err: any) => {
      toast.error(err.message || 'Convergence verification failed')
    },
  })

  // 2. Finance Approval Gate
  const approveFinanceMutation = useMutation({
    mutationFn: async ({ orderId, remarks }: { orderId: string; remarks?: string }) => {
      const res = await fetch(`/api/disbursement/orders/${encodeURIComponent(orderId)}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ remarks: remarks || 'Finance concurrence granted via Workspace' }),
      })
      if (!res.ok) {
        throw new Error(await parseApiError(res, 'Finance approval failed'))
      }
      return res.json()
    },
    onSuccess: () => {
      toast.success('Disbursement order approved by Finance. Ready for RTGS Execution.')
      options.refetchOrders?.()
      queryClient.invalidateQueries({ queryKey: ['disbursement-orders'] })
    },
    onError: (err: any) => {
      toast.error(err.message || 'Finance approval failed')
    },
  })

  // 3. RTGS Payment Execution
  const executeRtgsMutation = useMutation({
    mutationFn: async ({
      orderId,
      urn,
      ackFileId,
      utrRecords,
    }: {
      orderId: string
      urn?: string
      ackFileId?: string | null
      utrRecords?: Array<{ line_id: string; utr_reference: string; claim_id?: string }>
    }) => {
      const res = await fetch(`/api/disbursement/orders/${encodeURIComponent(orderId)}/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rtgs_urn: urn,
          rtgs_ack_file_id: ackFileId ?? null,
          utr_records: utrRecords,
        }),
      })
      if (!res.ok) {
        throw new Error(await parseApiError(res, 'RTGS execution failed'))
      }
      return res.json()
    },
    onSuccess: () => {
      toast.success('Payment executed & Form-D hash-chain entry created!')
      refreshAll()
    },
    onError: (err: any) => {
      toast.error(err.message || 'RTGS payment execution failed')
    },
  })

  // 4. Bank Scroll Reconciliation
  const reconcileMutation = useMutation({
    mutationFn: async ({ orderId, scrollRef }: { orderId: string; scrollRef: string }) => {
      const res = await fetch(`/api/disbursement/orders/${encodeURIComponent(orderId)}/reconcile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bank_scroll_ref: scrollRef }),
      })
      if (!res.ok) {
        throw new Error(await parseApiError(res, 'Reconciliation failed'))
      }
      return res.json()
    },
    onSuccess: () => {
      toast.success('Disbursement order reconciled against bank scroll successfully!')
      options.refetchOrders?.()
      queryClient.invalidateQueries({ queryKey: ['disbursement-orders'] })
    },
    onError: (err: any) => {
      toast.error(err.message || 'Reconciliation failed')
    },
  })

  // 5. Cryptographic Form-D Reversal
  const reverseLedgerMutation = useMutation({
    mutationFn: async ({ entryId, reason }: { entryId: string; reason: string }) => {
      const res = await fetch(`/api/disbursement/orders/${encodeURIComponent(entryId)}/reverse`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entry_id: entryId, reversal_reason: reason }),
      })
      if (!res.ok) {
        throw new Error(await parseApiError(res, 'Reversal failed'))
      }
      return res.json()
    },
    onSuccess: () => {
      toast.success('Cryptographic reversal entry appended to Form-D ledger!')
      options.refetchLedger?.()
      options.refetchChain?.()
      queryClient.invalidateQueries({ queryKey: ['disbursement-ledger'] })
      queryClient.invalidateQueries({ queryKey: ['disbursement-chain-verify'] })
    },
    onError: (err: any) => {
      toast.error(err.message || 'Reversal failed')
    },
  })

  // 6. Decrypt Bank Details (PII Audited Access)
  const decryptBankMutation = useMutation<BankDetails, Error, string>({
    mutationFn: async (orderId: string) => {
      const res = await fetch(`/api/disbursement/orders/${encodeURIComponent(orderId)}/decrypt-bank`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      })
      if (!res.ok) {
        throw new Error(await parseApiError(res, 'Failed to decrypt bank details'))
      }
      return res.json()
    },
    onSuccess: () => {
      toast.success('Bank credentials decrypted. Access has been recorded in audit log.')
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to decrypt bank details')
    },
  })

  // 7. Transform to Tribunal (Disputed Claims Judicial Deposit)
  const transformTribunalMutation = useMutation({
    mutationFn: async ({
      orderId,
      courtId,
      reason,
    }: {
      orderId: string
      courtId: string
      reason: string
    }) => {
      const res = await fetch(`/api/disbursement/orders/${encodeURIComponent(orderId)}/transform-tribunal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ court_id: courtId, reason }),
      })
      if (!res.ok) {
        throw new Error(await parseApiError(res, 'Tribunal transformation failed'))
      }
      return res.json()
    },
    onSuccess: () => {
      toast.success('Order transformed into Tribunal Court Deposit successfully!')
      options.refetchOrders?.()
      queryClient.invalidateQueries({ queryKey: ['disbursement-orders'] })
    },
    onError: (err: any) => {
      toast.error(err.message || 'Tribunal transformation failed')
    },
  })

  // 8. Create Disbursement Order
  const createOrderMutation = useMutation({
    mutationFn: async (payload: CreateDisbursementOrderInput) => {
      const res = await fetch('/api/disbursement/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        throw new Error(await parseApiError(res, 'Failed to create payment order'))
      }
      return res.json()
    },
    onSuccess: () => {
      toast.success('New disbursement payment order created successfully!')
      options.refetchOrders?.()
      queryClient.invalidateQueries({ queryKey: ['disbursement-orders'] })
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to create payment order')
    },
  })

  // 9. Sweep Annuities
  const sweepAnnuitiesMutation = useMutation({
    mutationFn: async (proposalId?: string) => {
      const res = await fetch('/api/disbursement/annuity/sweep', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proposal_id: proposalId || undefined }),
      })
      if (!res.ok) {
        throw new Error(await parseApiError(res, 'Sweep failed'))
      }
      return res.json()
    },
    onSuccess: (data) => {
      toast.success(
        `Sweep completed: ${data.installments_processed ?? 0} installments processed, ${
          data.orders_created?.length ?? 0
        } orders created!`
      )
      options.refetchAnnuities?.()
      options.refetchOrders?.()
      queryClient.invalidateQueries({ queryKey: ['disbursement-annuities'] })
      queryClient.invalidateQueries({ queryKey: ['disbursement-orders'] })
    },
    onError: (err: any) => {
      toast.error(err.message || 'Annuity sweep failed')
    },
  })

  // 10. Transfer Annuity Successor
  const transferSuccessorMutation = useMutation({
    mutationFn: async (payload: {
      schedule_id: string
      successor_citizen_id: string
      board_reference: string
      reason: string
    }) => {
      const res = await fetch('/api/disbursement/annuity/transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        throw new Error(await parseApiError(res, 'Transfer failed'))
      }
      return res.json()
    },
    onSuccess: () => {
      toast.success('Annuity successor transfer completed successfully!')
      options.refetchAnnuities?.()
      queryClient.invalidateQueries({ queryKey: ['disbursement-annuities'] })
    },
    onError: (err: any) => {
      toast.error(err.message || 'Transfer failed')
    },
  })

  // 11. Create Annuity Schedule
  const createAnnuityMutation = useMutation({
    mutationFn: async (payload: {
      award_line_id: string
      monthly_amount: number
      total_months: number
      start_date: string
      current_payee_citizen?: string | null
    }) => {
      const res = await fetch('/api/disbursement/annuity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        throw new Error(await parseApiError(res, 'Failed to create annuity schedule'))
      }
      return res.json()
    },
    onSuccess: () => {
      toast.success('Annuity schedule created!')
      options.refetchAnnuities?.()
      queryClient.invalidateQueries({ queryKey: ['disbursement-annuities'] })
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to create annuity schedule')
    },
  })


  // 3a. Release Batch (ADR DEC-56: Transitions FINANCE_APPROVED -> RELEASED & seals batch)
  const releaseBatchMutation = useMutation({
    mutationFn: async ({
      batchId,
      remarks,
    }: {
      batchId: string
      remarks?: string
    }) => {
      const res = await fetch(`/api/disbursement/batches/${encodeURIComponent(batchId)}/release`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          remarks: remarks || 'Authorized and released batch for bank transmission',
        }),
      })
      if (!res.ok) {
        throw new Error(await parseApiError(res, 'Batch release failed'))
      }
      return res.json()
    },
    onSuccess: (data) => {
      toast.success(
        `Batch released! Outbound transmission file generated with SHA-256: ${data.batch_hash?.slice(0, 12)}...`
      )
      refreshAll()
    },
    onError: (err: any) => {
      toast.error(err.message || 'Batch release failed')
    },
  })

  // 3b. Bulk Batch Settlement
  const settleBatchMutation = useMutation({
    mutationFn: async ({
      batchId,
      batchUtr,
      utrRecords,
      remarks,
    }: {
      batchId: string
      batchUtr?: string
      utrRecords?: Array<{ line_id: string; utr_reference: string; claim_id?: string }>
      remarks?: string
    }) => {
      const res = await fetch(`/api/disbursement/batches/${encodeURIComponent(batchId)}/settle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          batch_utr: batchUtr,
          utr_records: utrRecords,
          remarks: remarks || 'Bank return settlement processed',
        }),
      })
      if (!res.ok) {
        throw new Error(await parseApiError(res, 'Batch settlement failed'))
      }
      return res.json()
    },
    onSuccess: () => {
      toast.success('Disbursement batch settled & Form-D ledger updated!')
      refreshAll()
    },
    onError: (err: any) => {
      toast.error(err.message || 'Batch settlement failed')
    },
  })

  return {
    // RBAC
    user,
    roles,
    permissions,
    hasPermission,
    canView,
    canCreateOrder,
    canApprove,
    canExecute,
    canReconcile,
    canReverse,
    canDecryptBank,
    canManageAnnuity,
    canTransformTribunal,
    canExport,
    canRelease,
    canSettle,

    // Actions
    verifyConvergenceMutation,
    approveFinanceMutation,
    releaseBatchMutation,
    executeRtgsMutation,
    reconcileMutation,
    reverseLedgerMutation,
    decryptBankMutation,
    transformTribunalMutation,
    createOrderMutation,
    sweepAnnuitiesMutation,
    transferSuccessorMutation,
    createAnnuityMutation,
    settleBatchMutation,

    // Global refresh
    refreshAll,
  }
}
