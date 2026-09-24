'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  SectionCard,
  DataTable,
  StateBadge,
} from '@/shared/components/coalrr'
import type { Column } from '@/shared/components/coalrr'
import { formatINR, timeAgo } from '@/lib/utils/formatters'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Badge } from '@/shared/components/ui/badge'
import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert'
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from '@/shared/components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/shared/components/ui/dialog'
import { toast } from 'sonner'
import {
  CreditCard,
  CheckCircle2,
  AlertTriangle,
  Lock,
  RefreshCw,
  FileText,
  ShieldCheck,
  Building2,
  Calendar,
  RotateCcw,
  ArrowRight,
  Layers,
  Search,
  ExternalLink,
  Loader2,
  ChevronRight,
  Coins,
  Send,
  UserCheck,
} from 'lucide-react'
import { disbursementConfig } from '@/core/config/disbursement.config'

/* ─── API Fetchers ────────────────────────────────────────────────────────── */

interface ProposalOption {
  proposal_id?: string
  id?: string
  title?: string
  proposal_title?: string
  proposal_code?: string
  proposal_no?: string
  schedule_code?: string
  projectName?: string
  name?: string
  [key: string]: any
}

async function fetchProposals(): Promise<ProposalOption[]> {
  const res = await fetch('/api/proposals')
  if (!res.ok) return []
  const data = await res.json()
  return Array.isArray(data) ? data : data?.data || []
}

async function fetchOrders(proposalId?: string): Promise<any[]> {
  if (!proposalId) return []
  const res = await fetch(`/api/disbursement/orders?proposal_id=${encodeURIComponent(proposalId)}`)
  if (!res.ok) return []
  const data = await res.json()
  return Array.isArray(data) ? data : data?.data || []
}

async function fetchLedger(limit = 20, offset = 0): Promise<{ data: any[]; total: number }> {
  const res = await fetch(`/api/ledger?limit=${limit}&offset=${offset}`)
  if (!res.ok) return { data: [], total: 0 }
  return res.json()
}

async function fetchChainVerification(): Promise<{
  valid: boolean
  total_entries: number
  verified_count: number
  broken_at_entry_id: string | null
  broken_at_index: number | null
}> {
  const res = await fetch('/api/ledger/verify')
  if (!res.ok) return { valid: true, total_entries: 0, verified_count: 0, broken_at_entry_id: null, broken_at_index: null }
  return res.json()
}

async function fetchAnnuities(proposalId?: string): Promise<any[]> {
  const url = proposalId
    ? `/api/disbursement/annuity?proposal_id=${encodeURIComponent(proposalId)}`
    : '/api/disbursement/annuity'
  const res = await fetch(url)
  if (!res.ok) return []
  const data = await res.json()
  return Array.isArray(data) ? data : data?.data || []
}

/* ─── Component ───────────────────────────────────────────────────────────── */

export function DisbursementWorkspaceView() {
  const router = useRouter()
  const queryClient = useQueryClient()

  // State
  const [activeTab, setActiveTab] = React.useState<string>('orders')
  const [selectedProposalId, setSelectedProposalId] = React.useState<string>('')
  const [selectedOrder, setSelectedOrder] = React.useState<any | null>(null)
  const [selectedLedgerEntry, setSelectedLedgerEntry] = React.useState<any | null>(null)

  // Dialog States
  const [executeModalOpen, setExecuteModalOpen] = React.useState(false)
  const [reconcileModalOpen, setReconcileModalOpen] = React.useState(false)
  const [reverseModalOpen, setReverseModalOpen] = React.useState(false)
  const [successorModalOpen, setSuccessorModalOpen] = React.useState(false)
  const [createAnnuityModalOpen, setCreateAnnuityModalOpen] = React.useState(false)

  // Form Inputs
  const [rtgsUrn, setRtgsUrn] = React.useState('')
  const [bankScrollRef, setBankScrollRef] = React.useState('')
  const [reversalReason, setReversalReason] = React.useState('')
  const [selectedScheduleId, setSelectedScheduleId] = React.useState('')
  const [successorCitizenId, setSuccessorCitizenId] = React.useState('')
  const [successorBoardRef, setSuccessorBoardRef] = React.useState('')
  const [successorReason, setSuccessorReason] = React.useState('')

  // Create Annuity Form
  const [newAwardLineId, setNewAwardLineId] = React.useState('')
  const [newMonthlyAmount, setNewMonthlyAmount] = React.useState('5000')
  const [newTotalMonths, setNewTotalMonths] = React.useState('240')
  const [newStartDate, setNewStartDate] = React.useState(new Date().toISOString().slice(0, 10))
  const [newCitizenId, setNewCitizenId] = React.useState('')

  // Queries
  const { data: proposals = [], isLoading: loadingProposals } = useQuery({
    queryKey: ['disbursement-proposals'],
    queryFn: fetchProposals,
  })

  // Auto-select first proposal
  React.useEffect(() => {
    if (proposals.length > 0 && !selectedProposalId) {
      const first = proposals[0]
      const firstId = first.proposal_id || first.id || ''
      if (firstId) {
        setSelectedProposalId(firstId)
      }
    }
  }, [proposals, selectedProposalId])

  const { data: orders = [], isLoading: loadingOrders, refetch: refetchOrders } = useQuery({
    queryKey: ['disbursement-orders', selectedProposalId],
    queryFn: () => fetchOrders(selectedProposalId),
    enabled: Boolean(selectedProposalId),
  })

  const { data: ledgerResp = { data: [], total: 0 }, isLoading: loadingLedger, refetch: refetchLedger } = useQuery({
    queryKey: ['disbursement-ledger'],
    queryFn: () => fetchLedger(50, 0),
  })

  const { data: chainInfo, isLoading: loadingChain, refetch: refetchChain } = useQuery({
    queryKey: ['disbursement-chain-verify'],
    queryFn: fetchChainVerification,
  })

  const { data: annuities = [], isLoading: loadingAnnuities, refetch: refetchAnnuities } = useQuery({
    queryKey: ['disbursement-annuities', selectedProposalId],
    queryFn: () => fetchAnnuities(selectedProposalId),
  })

  // Mutations
  const verifyConvergenceMutation = useMutation({
    mutationFn: async (orderId: string) => {
      const res = await fetch(`/api/disbursement/orders/${orderId}/convergence`, { method: 'POST' })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.message || 'Convergence check failed')
      }
      return res.json()
    },
    onSuccess: (data) => {
      toast.success(
        data.can_proceed
          ? 'Convergence verified successfully! Order is ready for Finance approval.'
          : 'Convergence gate flagged issues. Check failures.'
      )
      refetchOrders()
    },
    onError: (err: any) => {
      toast.error(err.message)
    },
  })

  const approveFinanceMutation = useMutation({
    mutationFn: async (orderId: string) => {
      const res = await fetch(`/api/disbursement/orders/${orderId}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ remarks: 'Finance concurrence granted via Workspace' }),
      })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.message || 'Finance approval failed')
      }
      return res.json()
    },
    onSuccess: () => {
      toast.success('Order approved by Finance. Ready for RTGS Execution.')
      refetchOrders()
    },
    onError: (err: any) => {
      toast.error(err.message)
    },
  })

  const executeRtgsMutation = useMutation({
    mutationFn: async ({ orderId, urn }: { orderId: string; urn: string }) => {
      const res = await fetch(`/api/disbursement/orders/${orderId}/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rtgs_urn: urn }),
      })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.message || 'RTGS execution failed')
      }
      return res.json()
    },
    onSuccess: () => {
      toast.success('Payment executed & Form-D hash-chain entry created!')
      setExecuteModalOpen(false)
      setRtgsUrn('')
      refetchOrders()
      refetchLedger()
      refetchChain()
    },
    onError: (err: any) => {
      toast.error(err.message)
    },
  })

  const reconcileMutation = useMutation({
    mutationFn: async ({ orderId, scrollRef }: { orderId: string; scrollRef: string }) => {
      const res = await fetch(`/api/disbursement/orders/${orderId}/reconcile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bank_scroll_ref: scrollRef }),
      })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.message || 'Reconciliation failed')
      }
      return res.json()
    },
    onSuccess: () => {
      toast.success('Disbursement order reconciled successfully!')
      setReconcileModalOpen(false)
      setBankScrollRef('')
      refetchOrders()
    },
    onError: (err: any) => {
      toast.error(err.message)
    },
  })

  const reverseLedgerMutation = useMutation({
    mutationFn: async ({ entryId, reason }: { entryId: string; reason: string }) => {
      const res = await fetch(`/api/disbursement/orders/${entryId}/reverse`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entry_id: entryId, reversal_reason: reason }),
      })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.message || 'Reversal failed')
      }
      return res.json()
    },
    onSuccess: () => {
      toast.success('Cryptographic reversal entry appended to Form-D ledger!')
      setReverseModalOpen(false)
      setReversalReason('')
      refetchLedger()
      refetchChain()
    },
    onError: (err: any) => {
      toast.error(err.message)
    },
  })

  const sweepAnnuitiesMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/disbursement/annuity/sweep', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proposal_id: selectedProposalId || undefined }),
      })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.message || 'Sweep failed')
      }
      return res.json()
    },
    onSuccess: (data) => {
      toast.success(
        `Sweep completed: ${data.installments_processed} installments processed, ${data.orders_created.length} orders created!`
      )
      refetchAnnuities()
      refetchOrders()
    },
    onError: (err: any) => {
      toast.error(err.message)
    },
  })

  const transferSuccessorMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/disbursement/annuity/transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schedule_id: selectedScheduleId,
          successor_citizen_id: successorCitizenId,
          board_reference: successorBoardRef,
          reason: successorReason,
        }),
      })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.message || 'Transfer failed')
      }
      return res.json()
    },
    onSuccess: () => {
      toast.success('Annuity successor transfer completed successfully!')
      setSuccessorModalOpen(false)
      setSelectedScheduleId('')
      setSuccessorCitizenId('')
      setSuccessorBoardRef('')
      setSuccessorReason('')
      refetchAnnuities()
    },
    onError: (err: any) => {
      toast.error(err.message)
    },
  })

  const createAnnuityMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/disbursement/annuity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          award_line_id: newAwardLineId,
          monthly_amount: Number(newMonthlyAmount),
          total_months: Number(newTotalMonths),
          start_date: newStartDate,
          current_payee_citizen: newCitizenId || null,
        }),
      })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.message || 'Failed to create annuity')
      }
      return res.json()
    },
    onSuccess: () => {
      toast.success('Annuity schedule created!')
      setCreateAnnuityModalOpen(false)
      setNewAwardLineId('')
      refetchAnnuities()
    },
    onError: (err: any) => {
      toast.error(err.message)
    },
  })

  // Computed Financial Metrics
  const totalOrdersAmount = orders.reduce((sum, o) => sum + Number(o.total_amount || 0), 0)
  const executedOrders = orders.filter((o) => o.status === disbursementConfig.orderStatuses.EXECUTED)
  const reconciledOrders = orders.filter((o) => o.status === disbursementConfig.orderStatuses.RECONCILED)
  const draftOrders = orders.filter((o) => o.status === disbursementConfig.orderStatuses.DRAFT)
  const approvedOrders = orders.filter((o) => o.status === disbursementConfig.orderStatuses.FINANCE_APPROVED)

  return (
    <div className="space-y-6">
      {/* ─── Header & Proposal Selector ────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <CreditCard className="size-7 text-primary" />
            Disbursement & Permanent Ledger Workspace
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Module M8 · Payment Orders, RTGS Execution, Form-D Ledger, Annuities & Bank Reconciliation
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Label className="text-xs text-muted-foreground whitespace-nowrap">Proposal:</Label>
          <select
            value={selectedProposalId}
            onChange={(e) => setSelectedProposalId(e.target.value)}
            className="h-9 px-3 rounded-md border border-input bg-background text-sm focus-visible:ring-1 focus-visible:ring-ring"
          >
            {proposals.map((p, idx) => {
              const pId = p.proposal_id || p.id || `proposal-${idx}`
              const label =
                p.name ||
                p.title ||
                p.proposal_code ||
                p.schedule_code ||
                p.proposal_title ||
                p.projectName ||
                p.proposal_id?.slice(0, 8) ||
                p.id?.slice(0, 8) ||
                'Untitled Proposal'
              return (
                <option key={pId} value={p.proposal_id || p.id || ''}>
                  {label}
                </option>
              )
            })}
          </select>

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              refetchOrders()
              refetchLedger()
              refetchAnnuities()
              refetchChain()
            }}
          >
            <RefreshCw className="size-4 mr-1.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* ─── Main 12-Column Grid Layout ────────────────────────────────────── */}
      <div className="grid grid-cols-12 gap-6 items-start">
        {/* Left 8 Columns: 5 Functional Workspace Tabs */}
        <div className="col-span-12 lg:col-span-8 space-y-6">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="flex w-full overflow-x-auto sm:grid sm:grid-cols-5">
              <TabsTrigger value="orders">Orders & Conv</TabsTrigger>
              <TabsTrigger value="rtgs">RTGS Execution</TabsTrigger>
              <TabsTrigger value="ledger">Form-D Ledger</TabsTrigger>
              <TabsTrigger value="annuities">Annuities</TabsTrigger>
              <TabsTrigger value="reconciliation">Bank Reconcile</TabsTrigger>
            </TabsList>

            {/* TAB 1: Orders & Convergence */}
            <TabsContent value="orders" className="space-y-4 mt-4">
              <SectionCard
                title="Disbursement Payment Orders"
                description="Per-payee payment orders bundling Land (M4) and R&R (M7) compensation lines"
                action={
                  <Badge variant="outline" className="font-mono">
                    {orders.length} orders
                  </Badge>
                }
              >
                {loadingOrders ? (
                  <div className="p-8 text-center text-muted-foreground">
                    <Loader2 className="size-6 animate-spin mx-auto mb-2" />
                    Loading orders...
                  </div>
                ) : orders.length === 0 ? (
                  <div className="p-8 text-center text-muted-foreground border border-dashed rounded-md">
                    No disbursement orders found for this proposal.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b text-muted-foreground text-left">
                          <th className="py-2.5 px-3 font-medium">Order No / ID</th>
                          <th className="py-2.5 px-3 font-medium">Type</th>
                          <th className="py-2.5 px-3 font-medium">Payee</th>
                          <th className="py-2.5 px-3 font-medium text-right">Amount</th>
                          <th className="py-2.5 px-3 font-medium">Status</th>
                          <th className="py-2.5 px-3 font-medium text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {orders.map((ord) => (
                          <tr
                            key={ord.order_id}
                            className={`hover:bg-muted/50 cursor-pointer ${
                              selectedOrder?.order_id === ord.order_id ? 'bg-muted/60' : ''
                            }`}
                            onClick={() => setSelectedOrder(ord)}
                          >
                            <td className="py-3 px-3 font-mono text-xs">
                              {ord.order_no || ord.order_id?.slice(0, 8) || ord.id?.slice(0, 8) || '—'}
                            </td>
                            <td className="py-3 px-3">
                              <Badge variant="secondary" className="text-xs">
                                {ord.order_type}
                              </Badge>
                            </td>
                            <td className="py-3 px-3">
                              <div className="font-medium text-xs">{ord.payee_type}</div>
                              <div className="text-xs text-muted-foreground font-mono">
                                {ord.payee_pan_last4 ? `PAN: ••••${ord.payee_pan_last4}` : 'PAN: —'}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-right font-mono font-medium">
                              {formatINR(Number(ord.total_amount || 0))}
                            </td>
                            <td className="py-3 px-3">
                              <StateBadge state={ord.status} />
                            </td>
                            <td className="py-3 px-3 text-right space-x-1.5" onClick={(e) => e.stopPropagation()}>
                              {ord.status === disbursementConfig.orderStatuses.DRAFT && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => verifyConvergenceMutation.mutate(ord.order_id)}
                                  disabled={verifyConvergenceMutation.isPending}
                                >
                                  Check Gate
                                </Button>
                              )}
                              {ord.status === disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED && (
                                <Button
                                  size="sm"
                                  onClick={() => approveFinanceMutation.mutate(ord.order_id)}
                                  disabled={approveFinanceMutation.isPending}
                                >
                                  Finance Approve
                                </Button>
                              )}
                              {ord.status === disbursementConfig.orderStatuses.FINANCE_APPROVED && (
                                <Button
                                  size="sm"
                                  className="bg-brand hover:bg-brand/90 text-white"
                                  onClick={() => {
                                    setSelectedOrder(ord)
                                    setExecuteModalOpen(true)
                                  }}
                                >
                                  Execute RTGS
                                </Button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </SectionCard>
            </TabsContent>

            {/* TAB 2: RTGS Execution */}
            <TabsContent value="rtgs" className="space-y-4 mt-4">
              <SectionCard
                title="RTGS / Payment Execution Queue"
                description="Seals Finance-Approved orders with real-time bank transaction UTR numbers"
              >
                {approvedOrders.length === 0 ? (
                  <div className="p-8 text-center text-muted-foreground border border-dashed rounded-md">
                    No orders currently in FINANCE_APPROVED status ready for RTGS execution.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {approvedOrders.map((ord) => (
                      <div
                        key={ord.order_id}
                        className="p-4 rounded-lg border flex items-center justify-between bg-card hover:bg-muted/30"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-semibold">
                              {ord.order_no || ord.order_id}
                            </span>
                            <Badge variant="outline">{ord.order_type}</Badge>
                          </div>
                          <div className="text-xs text-muted-foreground mt-1">
                            Payee: {ord.payee_type} · Lines: {ord.lines?.length || 0} · Approved TS:{' '}
                            {ord.approved_ts ? new Date(ord.approved_ts * 1000).toLocaleDateString() : '—'}
                          </div>
                        </div>

                        <div className="flex items-center gap-4">
                          <div className="text-right">
                            <div className="font-mono font-bold text-base text-success dark:text-success">
                              {formatINR(Number(ord.total_amount || 0))}
                            </div>
                            <div className="text-xs text-muted-foreground">Ready for UTR seal</div>
                          </div>

                          <Button
                            size="sm"
                            className="bg-brand hover:bg-brand/90 text-white"
                            onClick={() => {
                              setSelectedOrder(ord)
                              setExecuteModalOpen(true)
                            }}
                          >
                            <Send className="size-4 mr-1.5" />
                            Seal & Execute
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </SectionCard>
            </TabsContent>

            {/* TAB 3: Form-D Ledger */}
            <TabsContent value="ledger" className="space-y-4 mt-4">
              <SectionCard
                title="Form-D Permanent Ledger"
                description="Append-only, SHA-256 hash-chained immutable compensation register"
                action={
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="font-mono">
                      {ledgerResp.total} entries
                    </Badge>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs gap-1.5 border-border/80 hover:bg-muted"
                      onClick={() => router.push('/payment-ledger')}
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-success" />
                      <span>Audit & Hash Verification</span>
                      <ExternalLink className="h-3 w-3 text-muted-foreground" />
                    </Button>
                  </div>
                }
              >
                {loadingLedger ? (
                  <div className="p-8 text-center text-muted-foreground">
                    <Loader2 className="size-6 animate-spin mx-auto mb-2" />
                    Loading Form-D ledger...
                  </div>
                ) : ledgerResp.data.length === 0 ? (
                  <div className="p-8 text-center text-muted-foreground border border-dashed rounded-md">
                    No Form-D ledger entries recorded yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b text-muted-foreground text-left">
                          <th className="py-2.5 px-2 font-medium">Entry ID</th>
                          <th className="py-2.5 px-2 font-medium">Payee Name</th>
                          <th className="py-2.5 px-2 font-medium text-right">Land (₹)</th>
                          <th className="py-2.5 px-2 font-medium text-right">R&R (₹)</th>
                          <th className="py-2.5 px-2 font-medium">RTGS UTR</th>
                          <th className="py-2.5 px-2 font-medium">Row Hash</th>
                          <th className="py-2.5 px-2 font-medium">State</th>
                          <th className="py-2.5 px-2 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y font-mono">
                        {ledgerResp.data.map((row) => (
                          <tr
                            key={row.id}
                            className={`hover:bg-muted/50 cursor-pointer ${
                              selectedLedgerEntry?.id === row.id ? 'bg-muted/60' : ''
                            }`}
                            onClick={() => setSelectedLedgerEntry(row)}
                          >
                            <td className="py-2.5 px-2 text-primary">{row.id ? `${row.id.slice(0, 8)}...` : '—'}</td>
                            <td className="py-2.5 px-2 font-sans font-medium">{row.payee_name || '—'}</td>
                            <td className="py-2.5 px-2 text-right">{formatINR(Number(row.amount_land || 0))}</td>
                            <td className="py-2.5 px-2 text-right">{formatINR(Number(row.amount_rnr || 0))}</td>
                            <td className="py-2.5 px-2 text-muted-foreground">
                              {row.rtgs_utr_reference || '—'}
                            </td>
                            <td className="py-2.5 px-2 text-muted-foreground text-xs ">
                              {row.row_hash ? `${row.row_hash.slice(0, 10)}...` : '—'}
                            </td>
                            <td className="py-2.5 px-2 font-sans">
                              <Badge
                                variant={row.state === 'reversed' ? 'destructive' : 'outline'}
                                className="text-xs"
                              >
                                {row.state}
                              </Badge>
                            </td>
                            <td className="py-2.5 px-2 text-right" onClick={(e) => e.stopPropagation()}>
                              {row.state !== 'reversed' && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 text-xs text-destructive hover:bg-destructive/10"
                                  onClick={() => {
                                    setSelectedLedgerEntry(row)
                                    setReverseModalOpen(true)
                                  }}
                                >
                                  <RotateCcw className="size-3.5 mr-1" />
                                  Reverse
                                </Button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </SectionCard>
            </TabsContent>

            {/* TAB 4: Annuities */}
            <TabsContent value="annuities" className="space-y-4 mt-4">
              <SectionCard
                title="Annuity Subsystem (RFCTLARR §31(1))"
                description="Monthly recurring subsistence grants and successor continuation tracking"
                action={
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => sweepAnnuitiesMutation.mutate()}
                      disabled={sweepAnnuitiesMutation.isPending}
                    >
                      <RefreshCw className="size-3.5 mr-1.5" />
                      Trigger Monthly Sweep
                    </Button>
                    <Button size="sm" onClick={() => setCreateAnnuityModalOpen(true)}>
                      <Coins className="size-3.5 mr-1.5" />
                      New Schedule
                    </Button>
                  </div>
                }
              >
                {loadingAnnuities ? (
                  <div className="p-8 text-center text-muted-foreground">
                    <Loader2 className="size-6 animate-spin mx-auto mb-2" />
                    Loading annuity schedules...
                  </div>
                ) : annuities.length === 0 ? (
                  <div className="p-8 text-center text-muted-foreground border border-dashed rounded-md">
                    No annuity schedules created yet.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {annuities.map((sch) => (
                      <div key={sch.schedule_id} className="p-4 rounded-lg border bg-card space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-semibold">
                              Schedule {sch.schedule_id ? sch.schedule_id.slice(0, 8) : (sch.id ? sch.id.slice(0, 8) : '—')}
                            </span>
                            <Badge
                              variant={
                                sch.status === disbursementConfig.annuityStatuses.ACTIVE
                                  ? 'default'
                                  : 'secondary'
                              }
                            >
                              {sch.status}
                            </Badge>
                          </div>

                          <div className="flex items-center gap-3">
                            <div className="text-right">
                              <span className="font-mono font-bold text-base text-primary">
                                {formatINR(Number(sch.monthly_amount || 0))}/mo
                              </span>
                              <div className="text-xs text-muted-foreground">
                                {sch.total_months} months total
                              </div>
                            </div>

                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setSelectedScheduleId(sch.schedule_id)
                                setSuccessorModalOpen(true)
                              }}
                            >
                              <UserCheck className="size-3.5 mr-1.5" />
                              Transfer Successor
                            </Button>
                          </div>
                        </div>

                        <div className="text-xs text-muted-foreground grid grid-cols-3 gap-2 pt-2 border-t">
                          <div>Award Line: {sch.award_line_id}</div>
                          <div>Start Date: {sch.start_date ? String(sch.start_date).slice(0, 10) : '—'}</div>
                          <div>
                            Installments:{' '}
                            {sch.installments ? `${sch.installments.length} generated` : 'Available'}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </SectionCard>
            </TabsContent>

            {/* TAB 5: Bank Reconciliation */}
            <TabsContent value="reconciliation" className="space-y-4 mt-4">
              <SectionCard
                title="Bank Scroll Reconciliation"
                description="Final stage of 6-state workflow: match executed bank UTR with daily bank scroll"
              >
                {executedOrders.length === 0 ? (
                  <div className="p-8 text-center text-muted-foreground border border-dashed rounded-md">
                    No EXECUTED orders waiting for bank scroll reconciliation.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {executedOrders.map((ord) => (
                      <div
                        key={ord.order_id}
                        className="p-4 rounded-lg border flex items-center justify-between bg-card"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-semibold">
                              {ord.order_no || ord.order_id}
                            </span>
                            <Badge variant="secondary">EXECUTED</Badge>
                          </div>
                          <div className="text-xs text-muted-foreground mt-1">
                            RTGS UTR: <span className="font-mono font-medium">{ord.rtgs_urn || '—'}</span> ·
                            Amount: {formatINR(Number(ord.total_amount || 0))}
                          </div>
                        </div>

                        <Button
                          size="sm"
                          onClick={() => {
                            setSelectedOrder(ord)
                            setReconcileModalOpen(true)
                          }}
                        >
                          <CheckCircle2 className="size-4 mr-1.5" />
                          Reconcile Order
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </SectionCard>
            </TabsContent>
          </Tabs>
        </div>

        {/* Right 4 Columns: 4 Section L Sidebar Cards */}
        <div className="col-span-12 lg:col-span-4 space-y-4">
          {/* Card 1: ConvergenceGateCard */}
          <SectionCard
            title="Convergence Gate (CL-1.1)"
            description="Per-payee statutory isolation check"
            className="border-primary/20"
          >
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between pb-2 border-b">
                <span className="text-muted-foreground">Fail-Closed Mode:</span>
                <Badge variant="outline" className="bg-success-soft text-success-soft-foreground border-success/20">
                  ENFORCED
                </Badge>
              </div>

              <div className="flex items-center justify-between pb-2 border-b">
                <span className="text-muted-foreground">Selected Order:</span>
                <span className="font-mono font-medium">
                  {selectedOrder ? (selectedOrder.order_no || selectedOrder.order_id?.slice(0, 8) || selectedOrder.id?.slice(0, 8) || 'Order') : 'None selected'}
                </span>
              </div>

              {selectedOrder ? (
                <div className="space-y-2">
                  <div className="text-muted-foreground">Status:</div>
                  <StateBadge state={selectedOrder.status} />

                  <div className="text-muted-foreground pt-1">Payee Type:</div>
                  <div className="font-medium">{selectedOrder.payee_type}</div>

                  <div className="text-muted-foreground pt-1">Plots Covered:</div>
                  <div className="text-xs font-mono">
                    {selectedOrder.lines?.length || 0} payroll lines
                  </div>

                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full mt-2"
                    onClick={() => verifyConvergenceMutation.mutate(selectedOrder.order_id)}
                    disabled={verifyConvergenceMutation.isPending}
                  >
                    Run Convergence Test
                  </Button>
                </div>
              ) : (
                <p className="text-muted-foreground italic">Click an order in the list to inspect gate parameters.</p>
              )}
            </div>
          </SectionCard>

          {/* Card 2: FinancialSummaryCard */}
          <SectionCard title="Financial Summary" description="Live disbursement totals for proposal">
            <div className="space-y-3">
              <div>
                <div className="text-xs text-muted-foreground">Total Orders Scheduled</div>
                <div className="text-xl font-bold font-mono">{formatINR(totalOrdersAmount)}</div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t text-xs">
                <div>
                  <span className="text-muted-foreground">Executed:</span>
                  <div className="font-semibold font-mono text-success">
                    {formatINR(executedOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0))}
                  </div>
                </div>

                <div>
                  <span className="text-muted-foreground">Reconciled:</span>
                  <div className="font-semibold font-mono text-primary">
                    {formatINR(reconciledOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t text-xs text-muted-foreground">
                <div>Draft: {draftOrders.length}</div>
                <div>Approved: {approvedOrders.length}</div>
              </div>
            </div>
          </SectionCard>

          {/* Card 3: HashChainIntegrityCard */}
          <SectionCard
            title="Hash Chain Integrity"
            description="Form-D cryptographic seal verification"
            action={
              <Button size="icon" variant="ghost" className="size-7" onClick={() => refetchChain()}>
                <RefreshCw className="size-3.5" />
              </Button>
            }
          >
            <div className="space-y-3 text-xs">
              <div className="flex items-center gap-2">
                <ShieldCheck
                  className={`size-5 ${
                    chainInfo?.valid ? 'text-success dark:text-success' : 'text-destructive'
                  }`}
                />
                <span className="font-semibold text-sm">
                  {chainInfo?.valid ? 'Cryptographic Chain Valid' : 'Integrity Broken'}
                </span>
              </div>

              <div className="space-y-1.5 pt-2 border-t">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Total Entries:</span>
                  <span className="font-mono font-medium">{chainInfo?.total_entries ?? 0}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Verified Count:</span>
                  <span className="font-mono font-medium">{chainInfo?.verified_count ?? 0}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Algorithm:</span>
                  <span className="font-mono font-medium">SHA-256 (Append-Only)</span>
                </div>
              </div>

              <Alert className="bg-muted/50 border-muted p-2.5">
                <AlertDescription className="text-xs text-muted-foreground">
                  Each row hash incorporates the previous row hash. No historical row can be altered or removed.
                </AlertDescription>
              </Alert>
            </div>
          </SectionCard>

          {/* Card 4: WorkflowTransitionsCard */}
          <SectionCard title="Workflow Transitions" description="6-state disbursement lifecycle">
            <div className="space-y-2 text-xs">
              <div className="flex items-center gap-1.5 text-muted-foreground">
                <span className="px-1.5 py-0.5 rounded bg-muted font-mono text-xs ">DRAFT</span>
                <ArrowRight className="size-3" />
                <span className="px-1.5 py-0.5 rounded bg-info-solid/10 text-info font-mono text-xs ">
                  CONVERGENCE_VERIFIED
                </span>
              </div>

              <div className="flex items-center gap-1.5 text-muted-foreground pl-4">
                <ArrowRight className="size-3" />
                <span className="px-1.5 py-0.5 rounded bg-info-soft0/10 text-info-soft-foreground font-mono text-xs ">
                  FINANCE_APPROVED
                </span>
              </div>

              <div className="flex items-center gap-1.5 text-muted-foreground pl-8">
                <ArrowRight className="size-3" />
                <span className="px-1.5 py-0.5 rounded bg-success/10 text-success font-mono text-xs ">
                  EXECUTED
                </span>
              </div>

              <div className="flex items-center gap-1.5 text-muted-foreground pl-12">
                <ArrowRight className="size-3" />
                <span className="px-1.5 py-0.5 rounded bg-brand text-white font-mono text-xs ">
                  RECONCILED
                </span>
              </div>

              <div className="pt-2 text-xs text-muted-foreground border-t">
                Retry path: <span className="font-mono">FAILED_EXECUTION → FINANCE_APPROVED</span>
              </div>
            </div>
          </SectionCard>
        </div>
      </div>

      {/* ─── Modals ────────────────────────────────────────────────────────── */}

      {/* Modal 1: Execute RTGS */}
      <Dialog open={executeModalOpen} onOpenChange={setExecuteModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Seal & Execute RTGS Payment</DialogTitle>
            <DialogDescription>
              Enter the bank RTGS UTR reference to seal order {selectedOrder?.order_no || selectedOrder?.order_id}.
              This creates the immutable Form-D cryptographic ledger row.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <Label className="text-xs">Order Amount</Label>
              <div className="text-lg font-bold font-mono">
                {selectedOrder ? formatINR(Number(selectedOrder.total_amount || 0)) : '—'}
              </div>
            </div>

            <div>
              <Label htmlFor="rtgs_urn" className="text-xs">
                RTGS UTR / URN Reference Number <span className="text-destructive">*</span>
              </Label>
              <Input
                id="rtgs_urn"
                placeholder="e.g. SBIN002938491823"
                value={rtgsUrn}
                onChange={(e) => setRtgsUrn(e.target.value)}
                className="font-mono mt-1"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setExecuteModalOpen(false)}>
              Cancel
            </Button>
            <Button
              className="bg-brand hover:bg-brand/90 text-white"
              onClick={() => {
                if (selectedOrder && rtgsUrn) {
                  executeRtgsMutation.mutate({ orderId: selectedOrder.order_id, urn: rtgsUrn })
                }
              }}
              disabled={!rtgsUrn || executeRtgsMutation.isPending}
            >
              {executeRtgsMutation.isPending && <Loader2 className="size-4 animate-spin mr-1.5" />}
              Confirm RTGS Execution
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal 2: Reconcile Order */}
      <Dialog open={reconcileModalOpen} onOpenChange={setReconcileModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Bank Scroll Reconciliation</DialogTitle>
            <DialogDescription>
              Match bank statement scroll reference against executed order{' '}
              {selectedOrder?.order_no || selectedOrder?.order_id}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <Label htmlFor="bank_scroll" className="text-xs">
                Bank Scroll Reference <span className="text-destructive">*</span>
              </Label>
              <Input
                id="bank_scroll"
                placeholder="e.g. SCROLL/2026-09/0049"
                value={bankScrollRef}
                onChange={(e) => setBankScrollRef(e.target.value)}
                className="mt-1 font-mono"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setReconcileModalOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (selectedOrder && bankScrollRef) {
                  reconcileMutation.mutate({ orderId: selectedOrder.order_id, scrollRef: bankScrollRef })
                }
              }}
              disabled={!bankScrollRef || reconcileMutation.isPending}
            >
              {reconcileMutation.isPending && <Loader2 className="size-4 animate-spin mr-1.5" />}
              Confirm Reconciliation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal 3: Reverse Ledger Entry */}
      <Dialog open={reverseModalOpen} onOpenChange={setReverseModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-destructive flex items-center gap-2">
              <AlertTriangle className="size-5" />
              Cryptographic Form-D Reversal
            </DialogTitle>
            <DialogDescription>
              Append a signed negative entry for entry {selectedLedgerEntry?.id?.slice(0, 8)}. The original entry
              remains immutable in the SHA-256 chain.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <Label htmlFor="reversal_reason" className="text-xs">
                Reversal Justification (min 5 characters) <span className="text-destructive">*</span>
              </Label>
              <Input
                id="reversal_reason"
                placeholder="e.g. Bank scroll mismatch / duplicate RTGS entry"
                value={reversalReason}
                onChange={(e) => setReversalReason(e.target.value)}
                className="mt-1"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setReverseModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (selectedLedgerEntry && reversalReason.length >= 5) {
                  reverseLedgerMutation.mutate({
                    entryId: selectedLedgerEntry.id,
                    reason: reversalReason,
                  })
                }
              }}
              disabled={reversalReason.length < 5 || reverseLedgerMutation.isPending}
            >
              {reverseLedgerMutation.isPending && <Loader2 className="size-4 animate-spin mr-1.5" />}
              Append Reversal
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal 4: Transfer Annuity Successor */}
      <Dialog open={successorModalOpen} onOpenChange={setSuccessorModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Transfer Annuity to Legal Successor</DialogTitle>
            <DialogDescription>
              Assign remaining installments to a designated heir upon board resolution.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <Label htmlFor="successor_citizen" className="text-xs">
                Successor Citizen Account UUID <span className="text-destructive">*</span>
              </Label>
              <Input
                id="successor_citizen"
                placeholder="e.g. 00000000-0000-0000-0000-000000000000"
                value={successorCitizenId}
                onChange={(e) => setSuccessorCitizenId(e.target.value)}
                className="mt-1 font-mono"
              />
            </div>

            <div>
              <Label htmlFor="board_ref" className="text-xs">
                Board / Statutory Resolution Reference <span className="text-destructive">*</span>
              </Label>
              <Input
                id="board_ref"
                placeholder="e.g. ECL/HQ/LEGAL/2026/RES-94"
                value={successorBoardRef}
                onChange={(e) => setSuccessorBoardRef(e.target.value)}
                className="mt-1"
              />
            </div>

            <div>
              <Label htmlFor="successor_reason" className="text-xs">
                Reason / Ground <span className="text-destructive">*</span>
              </Label>
              <Input
                id="successor_reason"
                placeholder="e.g. Legal heir certificate verified per SDM order"
                value={successorReason}
                onChange={(e) => setSuccessorReason(e.target.value)}
                className="mt-1"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setSuccessorModalOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => transferSuccessorMutation.mutate()}
              disabled={
                !successorCitizenId ||
                !successorBoardRef ||
                successorReason.length < 5 ||
                transferSuccessorMutation.isPending
              }
            >
              {transferSuccessorMutation.isPending && <Loader2 className="size-4 animate-spin mr-1.5" />}
              Transfer Successor
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal 5: Create Annuity Schedule */}
      <Dialog open={createAnnuityModalOpen} onOpenChange={setCreateAnnuityModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create New Annuity Schedule</DialogTitle>
            <DialogDescription>
              Pre-generates monthly annuity installments for an opted R&R beneficiary.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <Label htmlFor="award_line_id" className="text-xs">
                Award / R&R Payroll Line ID <span className="text-destructive">*</span>
              </Label>
              <Input
                id="award_line_id"
                placeholder="e.g. rnr_line_001"
                value={newAwardLineId}
                onChange={(e) => setNewAwardLineId(e.target.value)}
                className="mt-1 font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="monthly_amount" className="text-xs">
                  Monthly Amount (₹) <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="monthly_amount"
                  type="number"
                  value={newMonthlyAmount}
                  onChange={(e) => setNewMonthlyAmount(e.target.value)}
                  className="mt-1"
                />
              </div>

              <div>
                <Label htmlFor="total_months" className="text-xs">
                  Total Months (1-360) <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="total_months"
                  type="number"
                  value={newTotalMonths}
                  onChange={(e) => setNewTotalMonths(e.target.value)}
                  className="mt-1"
                />
              </div>
            </div>

            <div>
              <Label htmlFor="start_date" className="text-xs">
                Start Date <span className="text-destructive">*</span>
              </Label>
              <Input
                id="start_date"
                type="date"
                value={newStartDate}
                onChange={(e) => setNewStartDate(e.target.value)}
                className="mt-1"
              />
            </div>

            <div>
              <Label htmlFor="citizen_id" className="text-xs">
                Citizen Account UUID (Optional)
              </Label>
              <Input
                id="citizen_id"
                placeholder="e.g. 00000000-0000-0000-0000-000000000000"
                value={newCitizenId}
                onChange={(e) => setNewCitizenId(e.target.value)}
                className="mt-1 font-mono"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateAnnuityModalOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => createAnnuityMutation.mutate()}
              disabled={!newAwardLineId || Number(newMonthlyAmount) <= 0 || createAnnuityMutation.isPending}
            >
              {createAnnuityMutation.isPending && <Loader2 className="size-4 animate-spin mr-1.5" />}
              Create Schedule
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
