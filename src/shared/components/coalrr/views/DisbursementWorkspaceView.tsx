'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import {
  SectionCard,
  DataTable,
  StateBadge,
} from '@/shared/components/coalrr'
import {
  GenericWorkflowActionCenter,
  UnifiedWorkflowTimeline,
  StageProgressLine,
} from '@/shared/components/coalrr/workflow'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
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
  Key,
  Scale,
  Plus,
  Copy,
  Check,
  Eye,
  ShieldAlert,
  Download,
  UploadCloud,
  FileSpreadsheet,
  CheckCheck,
} from 'lucide-react'
import { parseBankReturnCsv, type BankReturnRecord } from '@/lib/utils/csv-parser'
import { Textarea } from '@/shared/components/ui/textarea'
import { disbursementConfig } from '@/core/config/disbursement.config'
import { useDisbursementActions } from '@/modules/disbursement/hooks/useDisbursementActions'
import type { BankDetails } from '@/modules/disbursement/services/DisbursementSecurityService'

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
  if (!res.ok) {
    throw new Error(`Ledger request failed (${res.status})`)
  }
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
  if (!res.ok) {
    throw new Error(`Ledger verification request failed (${res.status})`)
  }
  return res.json()
}

async function fetchAnnuities(proposalId?: string): Promise<any[]> {
  const url = proposalId
    ? `/api/disbursement/annuity?proposal_id=${encodeURIComponent(proposalId)}`
    : '/api/disbursement/annuity'
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`Annuity request failed (${res.status})`)
  }
  const data = await res.json()
  return Array.isArray(data) ? data : data?.data || []
}

/* ─── Component ───────────────────────────────────────────────────────────── */

export function DisbursementWorkspaceView() {
  const router = useRouter()

  // State
  const [activeTab, setActiveTab] = React.useState<string>('orders')
  // Explicit choice only; the effective proposal is derived below so no effect
  // has to write a default back into state.
  const [explicitProposalId, setExplicitProposalId] = React.useState<string>('')
  const [selectedOrder, setSelectedOrder] = React.useState<any | null>(null)
  const [selectedLedgerEntry, setSelectedLedgerEntry] = React.useState<any | null>(null)

  // Dialog States
  const [executeModalOpen, setExecuteModalOpen] = React.useState(false)
  const [approveModalOpen, setApproveModalOpen] = React.useState(false)
  const [selectedOrderToApprove, setSelectedOrderToApprove] = React.useState<any | null>(null)
  const [approvalRemarks, setApprovalRemarks] = React.useState('Finance concurrence granted per verified award schedule')

  const [reconcileModalOpen, setReconcileModalOpen] = React.useState(false)
  const [reverseModalOpen, setReverseModalOpen] = React.useState(false)
  const [successorModalOpen, setSuccessorModalOpen] = React.useState(false)
  const [createAnnuityModalOpen, setCreateAnnuityModalOpen] = React.useState(false)

  // Decrypt Bank Details Modal
  const [decryptModalOpen, setDecryptModalOpen] = React.useState(false)
  const [orderToDecrypt, setOrderToDecrypt] = React.useState<any | null>(null)
  const [decryptedBank, setDecryptedBank] = React.useState<BankDetails | null>(null)
  const [copiedField, setCopiedField] = React.useState<string | null>(null)

  // RTGS Export & Bulk CSV Settlement States
  const [executionMode, setExecutionMode] = React.useState<'single' | 'csv'>('single')
  const [csvRawText, setCsvRawText] = React.useState('')
  const [csvFileName, setCsvFileName] = React.useState('')
  const [parsedBankRecords, setParsedBankRecords] = React.useState<BankReturnRecord[]>([])
  const [isExporting, setIsExporting] = React.useState<string | null>(null)

  // Hydrate selected order lines
  React.useEffect(() => {
    if (!selectedOrder?.order_id) return
    let isCancelled = false
    fetch(`/api/disbursement/orders/${encodeURIComponent(selectedOrder.order_id)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((fullOrder) => {
        if (!isCancelled && fullOrder && Array.isArray(fullOrder.lines)) {
          setSelectedOrder((prev: any) =>
            prev?.order_id === fullOrder.order_id ? { ...prev, lines: fullOrder.lines } : prev
          )
        }
      })
      .catch(() => {})
    return () => {
      isCancelled = true
    }
  }, [selectedOrder?.order_id])



  // Computed matched records against selectedOrder.lines
  const matchedSettlement = React.useMemo(() => {
    if (parsedBankRecords.length === 0) {
      return {
        matchedRecords: [] as Array<{
          line_id: string
          utr_reference: string
          claim_id?: string
          status: string
          is_success: boolean
          ref_label: string
        }>,
        primaryUtr: '',
        validCount: 0,
        failedCount: 0,
      }
    }

    const lines = selectedOrder?.lines || []
    const matchedRecords: Array<{
      line_id: string
      utr_reference: string
      claim_id?: string
      status: string
      is_success: boolean
      ref_label: string
    }> = []

    let primaryUtr = ''

    if (lines.length > 0) {
      lines.forEach((line: any, idx: number) => {
        const lineSeq = idx + 1
        const txnRef = `TXN-${selectedOrder.order_id.slice(0, 8)}-${String(lineSeq).padStart(3, '0')}`

        const record = parsedBankRecords.find((rec) => {
          const r = rec.raw_reference.toLowerCase()
          return (
            (line.line_id && r === line.line_id.toLowerCase()) ||
            (line.claim_id && r === line.claim_id.toLowerCase()) ||
            (line.payroll_line_id && r === line.payroll_line_id.toLowerCase()) ||
            r === txnRef.toLowerCase() ||
            rec.line_seq === lineSeq ||
            r === String(lineSeq)
          )
        })

        if (record) {
          if (!primaryUtr && record.is_success && record.utr_number) {
            primaryUtr = record.utr_number
          }
          matchedRecords.push({
            line_id: line.line_id,
            utr_reference: record.utr_number,
            claim_id: line.claim_id || undefined,
            status: record.status,
            is_success: record.is_success,
            ref_label: line.claim_id ? `Claim ${line.claim_id.slice(0, 8)}` : `Line ${lineSeq}`,
          })
        }
      })
    } else {
      parsedBankRecords.forEach((rec, idx) => {
        if (!primaryUtr && rec.is_success && rec.utr_number) {
          primaryUtr = rec.utr_number
        }
        matchedRecords.push({
          line_id: rec.raw_reference || `line-${idx + 1}`,
          utr_reference: rec.utr_number,
          status: rec.status,
          is_success: rec.is_success,
          ref_label: rec.raw_reference || `Record #${idx + 1}`,
        })
      })
    }

    const validCount = matchedRecords.filter((r) => r.is_success && Boolean(r.utr_reference)).length
    const failedCount = matchedRecords.filter((r) => !r.is_success).length

    return {
      matchedRecords,
      primaryUtr,
      validCount,
      failedCount,
    }
  }, [parsedBankRecords, selectedOrder])

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setCsvFileName(file.name)
    const reader = new FileReader()
    reader.onload = (event) => {
      const text = String(event.target?.result || '')
      setCsvRawText(text)
      const parsed = parseBankReturnCsv(text)
      setParsedBankRecords(parsed)
      if (parsed.length === 0) {
        toast.error('No valid return records found in CSV')
      } else {
        toast.success(`Parsed ${parsed.length} records from ${file.name}`)
      }
    }
    reader.onerror = () => {
      toast.error('Failed to read CSV file')
    }
    reader.readAsText(file)
  }

  const handlePasteChange = (text: string) => {
    setCsvRawText(text)
    if (!text.trim()) {
      setParsedBankRecords([])
      return
    }
    const parsed = parseBankReturnCsv(text)
    setParsedBankRecords(parsed)
  }

  // Institutional / Department Payee state
  const [selectedDeptCode, setSelectedDeptCode] = React.useState<string>('FOREST_DEPT_NPV')
  const [deptName, setDeptName] = React.useState<string>('State Forest Department - NPV & CA Cell')
  const [deptChallanRef, setDeptChallanRef] = React.useState<string>('')
  const [deptSanctionRef, setDeptSanctionRef] = React.useState<string>('')
  const [deptBankIfsc, setDeptBankIfsc] = React.useState<string>('SBIN0000001')
  const [deptAccountNo, setDeptAccountNo] = React.useState<string>('30129481920')
  const [collectorTreasuryCode, setCollectorTreasuryCode] = React.useState<string>('TREASURY-WB-BURDWAN-01')

  // Tribunal Modal State
  const [tribunalModalOpen, setTribunalModalOpen] = React.useState(false)
  const [orderToTribunal, setOrderToTribunal] = React.useState<any | null>(null)
  const [tribunalCourtId, setTribunalCourtId] = React.useState('00000000-0000-0000-0000-000000000001')
  const [tribunalReason, setTribunalReason] = React.useState('Disputed land title under RFCTLARR §77 / Section 64')

  // Create Order Modal State
  const [createOrderModalOpen, setCreateOrderModalOpen] = React.useState(false)
  const [newOrderType, setNewOrderType] = React.useState<string>(disbursementConfig.orderTypes.LAND)
  const [newPayeeType, setNewPayeeType] = React.useState<string>(disbursementConfig.payeeTypes.INDIVIDUAL)
  const [newOrderAmount, setNewOrderAmount] = React.useState<string>('100000')
  const [newCitizenUuid, setNewCitizenUuid] = React.useState<string>('')
  const [claimantSearchQuery, setClaimantSearchQuery] = React.useState<string>('')

  // Form Inputs
  const [rtgsUrn, setRtgsUrn] = React.useState('')
  const [bankScrollRef, setBankScrollRef] = React.useState('')
  const [reversalReason, setReversalReason] = React.useState('')
  const [selectedScheduleId, setSelectedScheduleId] = React.useState('')
  const [successorCitizenId, setSuccessorCitizenId] = React.useState('')
  const [successorBoardRef, setSuccessorBoardRef] = React.useState('')
  const [successorReason, setSuccessorReason] = React.useState('')
  const [heirSearchQuery, setHeirSearchQuery] = React.useState('')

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

  // The first proposal is the implicit selection until the user picks one.
  // Deriving it means `selectedProposalId` becomes non-empty in the same render
  // the proposals arrive, so the gated queries below stay honest without an
  // effect pass that writes a default back into state.
  const firstProposalId = proposals[0] ? proposals[0].proposal_id || proposals[0].id || '' : ''
  const selectedProposalId = explicitProposalId || firstProposalId

  const { data: orders = [], isLoading: loadingOrders, refetch: refetchOrders } = useQuery({
    queryKey: ['disbursement-orders', selectedProposalId],
    queryFn: () => fetchOrders(selectedProposalId),
    enabled: Boolean(selectedProposalId),
  })

  // Fetched only when the ledger tab is opened — not on workspace mount.
  const { data: ledgerResp = { data: [], total: 0 }, isLoading: loadingLedger, refetch: refetchLedger } = useQuery({
    queryKey: ['disbursement-ledger'],
    queryFn: () => fetchLedger(50, 0),
    enabled: activeTab === 'ledger',
  })

  // Chain verification is an explicit affordance on the reconciliation tab, never mount-time state.
  const { data: chainInfo, isLoading: loadingChain, refetch: refetchChain } = useQuery({
    queryKey: ['disbursement-chain-verify'],
    queryFn: fetchChainVerification,
    enabled: activeTab === 'reconciliation',
  })

  // Read only by the annuities tab; a proposal is auto-selected on mount, so
  // gating on selection alone would still fetch this immediately.
  const { data: annuities = [], isLoading: loadingAnnuities, refetch: refetchAnnuities } = useQuery({
    queryKey: ['disbursement-annuities', selectedProposalId],
    queryFn: () => fetchAnnuities(selectedProposalId),
    enabled: activeTab === 'annuities' && Boolean(selectedProposalId),
  })

  const { data: claimsData = [] } = useQuery({
    queryKey: ['claims-for-disbursement', selectedProposalId],
    queryFn: async () => {
      const res = await fetch('/api/claims')
      if (!res.ok) {
        throw new Error(`Claims request failed (${res.status})`)
      }
      const data = await res.json()
      return Array.isArray(data) ? data : data?.data || []
    },
    // Consumed by the create-order, successor and create-annuity dialogs only —
    // fetch it when one of them is actually open.
    enabled: createOrderModalOpen || successorModalOpen || createAnnuityModalOpen,
  })

  // Selected proposal metadata
  const currentProposal = React.useMemo(() => {
    return proposals.find((p) => (p.proposal_id || p.id) === selectedProposalId) || null
  }, [proposals, selectedProposalId])

  const acquisitionModeId = Number(currentProposal?.acq_mode_id || 1)
  const acquisitionModeBadge = React.useMemo(() => {
    switch (acquisitionModeId) {
      case 1:
        return { label: 'Mode 1: CBA 1957', desc: 'Coal Bearing Areas Act · Direct Central Vesting' }
      case 2:
        return { label: 'Mode 2: RFCTLARR 2013', desc: 'Section 38 Statutory Pre-Deposit unlocks possession' }
      case 4:
        return { label: 'Mode 4: Forest Diversion', desc: 'FC Act 1980 / CAMPA & NPV statutory deposits' }
      case 6:
        return { label: 'Mode 6: Direct Purchase', desc: 'Bipartite Registered Sale Deed (BR-4)' }
      default:
        return { label: `Mode ${acquisitionModeId}: Standard`, desc: 'Standard Acquisition Procedure' }
    }
  }, [acquisitionModeId])

  // Pre-configured Statutory Courts for Tribunal Deposit
  const TRIBUNAL_COURTS = [
    {
      id: '00000000-0000-0000-0000-000000000001',
      name: 'District Judge Court / Land Acquisition Tribunal, Paschim Bardhaman (Asansol)',
      account: 'SBIN0000001 · A/C 10293847561',
      jurisdiction: 'Paschim Bardhaman District',
    },
    {
      id: '00000000-0000-0000-0000-000000000002',
      name: 'Special Land Acquisition Tribunal / Civil Court, Dhanbad',
      account: 'PUNB0000002 · A/C 20394857612',
      jurisdiction: 'Dhanbad Mining Area',
    },
    {
      id: '00000000-0000-0000-0000-000000000003',
      name: 'RFCTLARR Authority / District Court, Ranchi',
      account: 'SBIN0000003 · A/C 30495867123',
      jurisdiction: 'Ranchi / Central Coalfields',
    },
  ]

  // Pre-configured Institutional & Departmental Payees
  const INSTITUTIONAL_DEPTS = [
    {
      code: 'FOREST_DEPT_NPV',
      name: 'State Forest Department - NPV & CA Cell',
      ifsc: 'SBIN0000001',
      account: '30129481920',
      description: 'Net Present Value (NPV) & Compensatory Afforestation Fund',
    },
    {
      code: 'CAMPA_CA',
      name: 'CAMPA Executive Authority (Compensatory Afforestation)',
      ifsc: 'SBIN0000001',
      account: '30129481921',
      description: 'National / State CAMPA Afforestation Deposit Account',
    },
    {
      code: 'REVENUE_DEPT',
      name: 'State Land & Land Reforms / Revenue Department',
      ifsc: 'SBIN0000002',
      account: '20194827101',
      description: 'State Treasury revenue land settlement & mutation consideration',
    },
  ]

  // ─── Custom Action Hook with RBAC & Mutations ──────────────────────────────
  const {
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
    verifyConvergenceMutation,
    approveFinanceMutation,
    releaseBatchMutation,
    executeRtgsMutation,
    settleBatchMutation,
    reconcileMutation,
    reverseLedgerMutation,
    decryptBankMutation,
    transformTribunalMutation,
    createOrderMutation,
    sweepAnnuitiesMutation,
    transferSuccessorMutation,
    createAnnuityMutation,
    refreshAll,
  } = useDisbursementActions({
    refetchOrders,
    refetchLedger,
    refetchChain,
    refetchAnnuities,
  })

  const isExportableStatus = React.useCallback(
    (status?: string | null) =>
      [
        disbursementConfig.orderStatuses.FINANCE_APPROVED,
        disbursementConfig.orderStatuses.RELEASED,
        disbursementConfig.orderStatuses.SETTLED,
        disbursementConfig.orderStatuses.EXECUTED,
      ].includes(status as any),
    []
  )

  const handleExportRtgs = async (batchId: string, orderNo?: string | null) => {
    if (!canExport) {
      toast.error('You do not have permission to export RTGS batch files')
      return
    }

    setIsExporting(batchId)
    try {
      const res = await fetch(`/api/disbursement/batches/${encodeURIComponent(batchId)}/export`)
      if (!res.ok) {
        let errorMsg = 'Failed to export RTGS batch file'
        try {
          const json = await res.json()
          errorMsg = json.error || json.message || errorMsg
        } catch {
          const text = await res.text()
          if (text) errorMsg = text
        }
        toast.error(errorMsg)
        return
      }

      const blob = await res.blob()
      const contentDisposition = res.headers.get('content-disposition')
      let filename = `RTGS_BATCH_${orderNo || batchId.slice(0, 8)}.csv`
      if (contentDisposition) {
        const match = contentDisposition.match(/filename=["']?([^"';]+)["']?/)
        if (match && match[1]) {
          filename = match[1]
        }
      }

      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      window.URL.revokeObjectURL(url)

      toast.success(`Exported ${filename}`)
    } catch (err: any) {
      toast.error(err?.message || 'Error exporting RTGS CSV')
    } finally {
      setIsExporting(null)
    }
  }

  const isSubmittingExecution = executeRtgsMutation.isPending || settleBatchMutation.isPending

  const handleConfirmExecution = () => {
    if (!selectedOrder) return

    if (executionMode === 'single') {
      if (!rtgsUrn.trim()) {
        toast.error('Please enter the RTGS UTR reference number')
        return
      }

      if (selectedOrder.status === disbursementConfig.orderStatuses.RELEASED) {
        settleBatchMutation.mutate(
          {
            batchId: selectedOrder.order_id,
            batchUtr: rtgsUrn.trim(),
            remarks: 'Single manual RTGS settlement',
          },
          {
            onSuccess: () => {
              setExecuteModalOpen(false)
              setRtgsUrn('')
            },
          }
        )
      } else {
        executeRtgsMutation.mutate(
          { orderId: selectedOrder.order_id, urn: rtgsUrn.trim() },
          {
            onSuccess: () => {
              setExecuteModalOpen(false)
              setRtgsUrn('')
            },
          }
        )
      }
    } else {
      if (matchedSettlement.matchedRecords.length === 0) {
        toast.error('No matched UTR records found to settle')
        return
      }

      const validRecords = matchedSettlement.matchedRecords
        .filter((r) => r.is_success && Boolean(r.utr_reference))
        .map((r) => ({
          line_id: r.line_id,
          utr_reference: r.utr_reference,
          claim_id: r.claim_id,
        }))

      if (validRecords.length === 0) {
        toast.error('No valid successful UTR records found in return CSV')
        return
      }

      const effectiveUtr = matchedSettlement.primaryUtr || validRecords[0]?.utr_reference || 'BULK_RETURN'

      if (selectedOrder.status === disbursementConfig.orderStatuses.RELEASED) {
        settleBatchMutation.mutate(
          {
            batchId: selectedOrder.order_id,
            batchUtr: effectiveUtr,
            utrRecords: validRecords,
            remarks: `Bulk settlement via Bank Return CSV (${validRecords.length} records)`,
          },
          {
            onSuccess: () => {
              setExecuteModalOpen(false)
              setCsvRawText('')
              setCsvFileName('')
              setParsedBankRecords([])
            },
          }
        )
      } else {
        executeRtgsMutation.mutate(
          {
            orderId: selectedOrder.order_id,
            urn: effectiveUtr,
            utrRecords: validRecords,
          },
          {
            onSuccess: () => {
              setExecuteModalOpen(false)
              setCsvRawText('')
              setCsvFileName('')
              setParsedBankRecords([])
            },
          }
        )
      }
    }
  }

  // Copy helper
  const handleCopy = (text: string, field: string) => {
    navigator.clipboard.writeText(text)
    setCopiedField(field)
    setTimeout(() => setCopiedField(null), 2000)
    toast.success(`${field} copied to clipboard`)
  }

  // Computed Financial Metrics
  const totalOrdersAmount = orders.reduce((sum, o) => sum + Number(o.total_amount || 0), 0)
  const executedOrders = orders.filter((o) => o.status === disbursementConfig.orderStatuses.EXECUTED)
  const reconciledOrders = orders.filter((o) => o.status === disbursementConfig.orderStatuses.RECONCILED)
  const draftOrders = orders.filter((o) => o.status === disbursementConfig.orderStatuses.DRAFT)
  const approvedOrders = orders.filter((o) => o.status === disbursementConfig.orderStatuses.FINANCE_APPROVED)

  // Header refresh stays scoped to the active tab. Calling `refreshAll` here
  // would force-fetch the ledger, chain and annuities queries even though they
  // are disabled until their tab is opened.
  const handleRefresh = React.useCallback(() => {
    refetchOrders()
    if (activeTab === 'ledger') refetchLedger()
    if (activeTab === 'reconciliation') refetchChain()
    if (activeTab === 'annuities') refetchAnnuities()
  }, [activeTab, refetchOrders, refetchLedger, refetchChain, refetchAnnuities])

  return (
    <div className="space-y-6">
      {/* ─── Header & Proposal Selector ────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
              <CreditCard className="size-7 text-primary" />
              Disbursement & Permanent Ledger Workspace
            </h1>
            <Badge variant="outline" className="font-mono text-xs font-semibold px-2.5 py-0.5 bg-primary/10 border-primary/30 text-primary">
              [{acquisitionModeBadge.label}]
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Module M8 · Payment Orders, RTGS Execution, Form-D Ledger, Annuities & Bank Reconciliation
            <span className="hidden sm:inline"> · </span>
            <span className="text-xs text-primary font-medium">{acquisitionModeBadge.desc}</span>
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Label className="text-xs text-muted-foreground whitespace-nowrap">Proposal:</Label>
          <select
            value={selectedProposalId}
            onChange={(e) => setExplicitProposalId(e.target.value)}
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

          <Button variant="outline" size="sm" onClick={handleRefresh}>
            <RefreshCw className="size-4 mr-1.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Canonical Workflow Stage Progress Bar (DEC-40) */}
      <StageProgressLine
        workflowCode={MODULE_CODES.DISBURSEMENT}
        currentStateCode={selectedOrder?.status || 'DRAFT'}
      />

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
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="font-mono">
                      {orders.length} orders
                    </Badge>
                    {canCreateOrder && (
                      <Button
                        size="sm"
                        className="h-8 text-xs gap-1.5"
                        onClick={() => setCreateOrderModalOpen(true)}
                      >
                        <Plus className="size-3.5" />
                        New Order
                      </Button>
                    )}
                  </div>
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
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <div className="font-medium text-xs">{ord.payee_type}</div>
                                {ord.is_disputed && (
                                  <Badge variant="destructive" className="text-xs px-1 py-0 uppercase">
                                    DISPUTED TITLE
                                  </Badge>
                                )}
                              </div>
                              <div className="text-xs text-muted-foreground font-mono">
                                {ord.payee_pan_last4 ? `PAN: ••••${ord.payee_pan_last4}` : 'PAN: —'}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-right font-mono font-medium">
                              <div>{formatINR(Number(ord.total_amount || 0))}</div>
                              {/* Statutory Post-Disbursement Handoff Cues */}
                              {['SETTLED', 'EXECUTED', 'RECONCILED'].includes(ord.status) && (
                                <div className="text-xs font-sans font-normal text-success mt-0.5">
                                  {acquisitionModeId === 1 && 'Ready for S-11 Statutory Vesting'}
                                  {acquisitionModeId === 2 && 'Ready for State Land Revenue Mutation'}
                                  {acquisitionModeId === 4 && 'Stage-II Forest Clearance Complete'}
                                  {acquisitionModeId === 6 && 'Sale Deed Consideration Settled'}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              <StateBadge state={ord.status} />
                            </td>
                            <td className="py-3 px-3 text-right space-x-1.5" onClick={(e) => e.stopPropagation()}>
                              {/* Decrypt Bank Action */}
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-xs px-2 text-muted-foreground hover:text-foreground"
                                title={canDecryptBank ? 'View decrypted bank details' : 'Requires Decrypt Bank privilege'}
                                disabled={!canDecryptBank}
                                onClick={() => {
                                  setOrderToDecrypt(ord)
                                  setDecryptedBank(null)
                                  setDecryptModalOpen(true)
                                }}
                              >
                                <Key className="size-3.5" />
                              </Button>

                              {/* State-dependent Action Buttons */}
                              {ord.status === disbursementConfig.orderStatuses.DRAFT && (
                                <>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => verifyConvergenceMutation.mutate(ord.order_id)}
                                    disabled={verifyConvergenceMutation.isPending}
                                  >
                                    {verifyConvergenceMutation.isPending && (
                                      <Loader2 className="size-3.5 animate-spin mr-1" />
                                    )}
                                    Check Gate
                                  </Button>
                                  {canTransformTribunal && (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-7 text-xs text-warning-600 hover:text-warning-700 hover:bg-warning-50 dark:hover:bg-warning-950/30"
                                      title="Deposit disputed claim with Judicial Tribunal"
                                      onClick={() => {
                                        setOrderToTribunal(ord)
                                        setTribunalModalOpen(true)
                                      }}
                                    >
                                      <Scale className="size-3.5 mr-1" />
                                      Tribunal
                                    </Button>
                                  )}
                                </>
                              )}

                              {ord.status === disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED && (
                                <>
                                  <Button
                                    size="sm"
                                    onClick={() => {
                                      setSelectedOrderToApprove(ord)
                                      setApproveModalOpen(true)
                                    }}
                                    disabled={!canApprove}
                                    title={canApprove ? 'Grant Finance Concurrence' : 'Requires Finance Approval privilege'}
                                  >
                                    Finance Approve
                                  </Button>
                                  {canTransformTribunal && (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-7 text-xs text-warning-600 hover:text-warning-700 hover:bg-warning-50 dark:hover:bg-warning-950/30"
                                      title="Deposit disputed claim with Judicial Tribunal"
                                      onClick={() => {
                                        setOrderToTribunal(ord)
                                        setTribunalModalOpen(true)
                                      }}
                                    >
                                      <Scale className="size-3.5 mr-1" />
                                      Tribunal
                                    </Button>
                                  )}
                                </>
                              )}

                              {isExportableStatus(ord.status) && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs px-2 gap-1 border-primary/40 text-primary hover:bg-primary/10"
                                  title="Export RTGS bank transmission CSV file"
                                  disabled={!canExport || isExporting === ord.order_id}
                                  onClick={() => handleExportRtgs(ord.order_id, ord.order_no)}
                                >
                                  {isExporting === ord.order_id ? (
                                    <Loader2 className="size-3 animate-spin" />
                                  ) : (
                                    <Download className="size-3" />
                                  )}
                                  <span className="hidden sm:inline">Export RTGS</span>
                                </Button>
                              )}

                              {ord.status === disbursementConfig.orderStatuses.FINANCE_APPROVED && (
                                <Button
                                  size="sm"
                                  className="bg-brand hover:bg-brand/90 text-white"
                                  onClick={async () => {
                                    await releaseBatchMutation.mutateAsync({ batchId: ord.order_id })
                                    handleExportRtgs(ord.order_id, ord.order_no)
                                  }}
                                  disabled={!canRelease || releaseBatchMutation.isPending}
                                  title={canRelease ? 'Generate Outbound Transmission File & Release Batch' : 'Requires Release privilege'}
                                >
                                  Generate Outbound Transmission File
                                </Button>
                              )}

                              {ord.status === disbursementConfig.orderStatuses.RELEASED && (
                                <Button
                                  size="sm"
                                  className="bg-success hover:bg-success/90 text-white"
                                  onClick={() => {
                                    setSelectedOrder(ord)
                                    setExecuteModalOpen(true)
                                  }}
                                  disabled={!canSettle}
                                  title={canSettle ? 'Acknowledge Bank Settlement (UTR / Return Scroll)' : 'Requires Settlement privilege'}
                                >
                                  Acknowledge Bank Settlement
                                </Button>
                              )}

                              {ord.status === disbursementConfig.orderStatuses.EXECUTED && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setSelectedOrder(ord)
                                    setReconcileModalOpen(true)
                                  }}
                                  disabled={!canReconcile}
                                  title={canReconcile ? 'Match Bank Scroll' : 'Requires Reconcile privilege'}
                                >
                                  <CheckCircle2 className="size-3.5 mr-1 text-success" />
                                  Reconcile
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

            {/* TAB 2: RTGS Execution (ADR DEC-56 Offline Banking Workflow) */}
            <TabsContent value="rtgs" className="space-y-4 mt-4">
              <SectionCard
                title="RTGS / Offline Bank Transmission Queue"
                description="Manage outbound transmission batches and ingest bank return scrolls under ADR DEC-56"
              >
                {(() => {
                  const eligibleRtgsOrders = orders.filter(
                    (o) =>
                      o.status === disbursementConfig.orderStatuses.FINANCE_APPROVED ||
                      o.status === disbursementConfig.orderStatuses.RELEASED
                  )

                  if (eligibleRtgsOrders.length === 0) {
                    return (
                      <div className="p-8 text-center text-muted-foreground border border-dashed rounded-md">
                        No orders currently in FINANCE_APPROVED or RELEASED status awaiting bank transmission.
                      </div>
                    )
                  }

                  return (
                    <div className="space-y-3">
                      {eligibleRtgsOrders.map((ord) => (
                        <div
                          key={ord.order_id}
                          className="p-4 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-card hover:bg-muted/30"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-sm font-semibold">
                                {ord.order_no || ord.order_id}
                              </span>
                              <Badge variant="outline">{ord.order_type}</Badge>
                              <StateBadge state={ord.status} />
                              {ord.is_disputed && (
                                <Badge variant="destructive" className="text-xs uppercase">
                                  DISPUTED
                                </Badge>
                              )}
                            </div>
                            <div className="text-xs text-muted-foreground mt-1">
                              Payee: {ord.payee_type} · Lines: {ord.lines?.length || 0} · Approved TS:{' '}
                              {ord.approved_ts ? new Date(ord.approved_ts * 1000).toLocaleDateString() : '—'}
                              {ord.status === disbursementConfig.orderStatuses.RELEASED && (
                                <span className="text-brand font-medium ml-2">
                                  (Transmitted / Released to Bank)
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-4">
                            <div className="text-right">
                              <div className="font-mono font-bold text-base text-success dark:text-success">
                                {formatINR(Number(ord.total_amount || 0))}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {ord.status === disbursementConfig.orderStatuses.FINANCE_APPROVED
                                  ? 'Awaiting Batch Release'
                                  : 'Awaiting Bank Scroll Ingestion'}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 flex-wrap">
                              {/* If FINANCE_APPROVED: Provide "Release Batch & Export Outbound CSV" */}
                              {ord.status === disbursementConfig.orderStatuses.FINANCE_APPROVED && (
                                <Button
                                  size="sm"
                                  className="bg-brand hover:bg-brand/90 text-white gap-1.5 font-medium shadow-sm"
                                  onClick={async () => {
                                    await releaseBatchMutation.mutateAsync({ batchId: ord.order_id })
                                    handleExportRtgs(ord.order_id, ord.order_no)
                                  }}
                                  disabled={!canRelease || releaseBatchMutation.isPending}
                                  title="Transition batch to RELEASED and download outbound transmission CSV"
                                >
                                  {releaseBatchMutation.isPending ? (
                                    <Loader2 className="size-3.5 animate-spin mr-1" />
                                  ) : (
                                    <Download className="size-3.5" />
                                  )}
                                  Release Batch & Export Outbound CSV
                                </Button>
                              )}

                              {/* If already RELEASED: Provide Ingest Bank Return Scroll CSV or Record UTR */}
                              {ord.status === disbursementConfig.orderStatuses.RELEASED && (
                                <>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="border-primary/40 text-primary hover:bg-primary/10 gap-1.5 font-medium shadow-sm"
                                    onClick={() => handleExportRtgs(ord.order_id, ord.order_no)}
                                    disabled={!canExport || isExporting === ord.order_id}
                                    title="Re-download outbound bank CSV file"
                                  >
                                    {isExporting === ord.order_id ? (
                                      <Loader2 className="size-3.5 animate-spin" />
                                    ) : (
                                      <Download className="size-3.5" />
                                    )}
                                    Download Outbound CSV
                                  </Button>

                                  <Button
                                    size="sm"
                                    className="bg-success hover:bg-success/90 text-white gap-1.5"
                                    onClick={() => {
                                      setSelectedOrder(ord)
                                      setExecutionMode('csv')
                                      setExecuteModalOpen(true)
                                    }}
                                    disabled={!canSettle}
                                    title="Upload bank debit advice scroll CSV with UTR numbers"
                                  >
                                    <UploadCloud className="size-3.5" />
                                    Ingest Bank Return Scroll CSV
                                  </Button>

                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => {
                                      setSelectedOrder(ord)
                                      setExecutionMode('single')
                                      setExecuteModalOpen(true)
                                    }}
                                    disabled={!canSettle}
                                    title="Manually input bank UTR reference"
                                  >
                                    Record Bank Debit Advice UTR
                                  </Button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                })()}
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
                                  disabled={!canReverse}
                                  title={canReverse ? 'Cryptographic negative reversal' : 'Requires Finance Approval privilege'}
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
                      onClick={() => sweepAnnuitiesMutation.mutate(selectedProposalId || undefined)}
                      disabled={!canManageAnnuity || sweepAnnuitiesMutation.isPending}
                      title={canManageAnnuity ? 'Trigger monthly sweep' : 'Requires Annuity Manage privilege'}
                    >
                      {sweepAnnuitiesMutation.isPending ? (
                        <Loader2 className="size-3.5 animate-spin mr-1.5" />
                      ) : (
                        <RefreshCw className="size-3.5 mr-1.5" />
                      )}
                      Trigger Monthly Sweep
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => setCreateAnnuityModalOpen(true)}
                      disabled={!canManageAnnuity}
                      title={canManageAnnuity ? 'Create annuity schedule' : 'Requires Annuity Manage privilege'}
                    >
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
                              disabled={!canManageAnnuity}
                              title={canManageAnnuity ? 'Transfer to successor' : 'Requires Annuity Manage privilege'}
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
                          disabled={!canReconcile}
                          title={canReconcile ? 'Match bank scroll' : 'Requires Reconcile privilege'}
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
          {/* Card 1: ConvergenceGateCard & Order Control */}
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

              {/* Statutory Convergence Rules by Mode */}
              <div className="p-2 rounded bg-muted/50 border border-muted text-xs space-y-1">
                <div className="font-semibold text-foreground flex items-center gap-1">
                  <span>Acquisition Mode Convergence:</span>
                </div>
                {acquisitionModeId === 2 && (
                  <div className="text-primary">
                    • <strong>Section 38 Statutory Pre-Deposit:</strong> Order release commits advance compensation with Treasury/Collector, unlocking lawful physical possession prior to individual apportionment.
                  </div>
                )}
                {acquisitionModeId === 6 && (
                  <div className="text-primary">
                    • <strong>Bipartite Sale Deed (BR-4):</strong> Direct private purchase requires executed deed registration number (<code>deed_reg_no</code>) to satisfy possession convergence.
                  </div>
                )}
                {acquisitionModeId === 4 && (
                  <div className="text-primary">
                    • <strong>Forest NPV & CAMPA Deposit:</strong> Stage-II clearance requires statutory transfer to Forest Dept & CAMPA Authority before possession vesting.
                  </div>
                )}
                {acquisitionModeId === 1 && (
                  <div className="text-muted-foreground">
                    • <strong>CBA Section 11:</strong> Direct central vesting upon s.9(1) declaration; payment seals ledger entries.
                  </div>
                )}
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

                  <div className="space-y-2 pt-2 border-t">
                    {selectedOrder.status === disbursementConfig.orderStatuses.DRAFT && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="w-full"
                        onClick={() => verifyConvergenceMutation.mutate(selectedOrder.order_id)}
                        disabled={verifyConvergenceMutation.isPending}
                      >
                        {verifyConvergenceMutation.isPending && (
                          <Loader2 className="size-3.5 animate-spin mr-1.5" />
                        )}
                        Run Convergence Test
                      </Button>
                    )}

                    {selectedOrder.status === disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED && (
                      <Button
                        size="sm"
                        className="w-full"
                        onClick={() => {
                          setSelectedOrderToApprove(selectedOrder)
                          setApproveModalOpen(true)
                        }}
                        disabled={!canApprove || approveFinanceMutation.isPending}
                      >
                        <ShieldCheck className="size-3.5 mr-1.5" />
                        Grant Finance Approval
                      </Button>
                    )}

                    {isExportableStatus(selectedOrder.status) && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="w-full gap-2 border-primary/40 text-primary hover:bg-primary/10 font-medium"
                        onClick={() => handleExportRtgs(selectedOrder.order_id, selectedOrder.order_no)}
                        disabled={!canExport || isExporting === selectedOrder.order_id}
                        title="Download RTGS bank batch CSV transmission file"
                      >
                        {isExporting === selectedOrder.order_id ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <Download className="size-3.5" />
                        )}
                        Export RTGS CSV
                      </Button>
                    )}

                    {selectedOrder.status === disbursementConfig.orderStatuses.FINANCE_APPROVED && (
                      <Button
                        size="sm"
                        className="w-full bg-brand hover:bg-brand/90 text-white"
                        onClick={async () => {
                          await releaseBatchMutation.mutateAsync({ batchId: selectedOrder.order_id })
                          handleExportRtgs(selectedOrder.order_id, selectedOrder.order_no)
                        }}
                        disabled={!canRelease || releaseBatchMutation.isPending}
                      >
                        <Download className="size-3.5 mr-1.5" />
                        Generate Outbound Transmission File
                      </Button>
                    )}

                    {selectedOrder.status === disbursementConfig.orderStatuses.RELEASED && (
                      <Button
                        size="sm"
                        className="w-full bg-success hover:bg-success/90 text-white"
                        onClick={() => {
                          setExecuteModalOpen(true)
                        }}
                        disabled={!canSettle || executeRtgsMutation.isPending || settleBatchMutation.isPending}
                      >
                        <CheckCircle2 className="size-3.5 mr-1.5" />
                        Acknowledge Bank Settlement
                      </Button>
                    )}

                    {selectedOrder.status === disbursementConfig.orderStatuses.EXECUTED && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="w-full"
                        onClick={() => {
                          setReconcileModalOpen(true)
                        }}
                        disabled={!canReconcile || reconcileMutation.isPending}
                      >
                        <CheckCircle2 className="size-3.5 mr-1.5 text-success" />
                        Reconcile Bank Scroll
                      </Button>
                    )}

                    {/* Decrypt bank details trigger */}
                    <Button
                      size="sm"
                      variant="secondary"
                      className="w-full gap-1.5 text-xs"
                      disabled={!canDecryptBank}
                      onClick={() => {
                        setOrderToDecrypt(selectedOrder)
                        setDecryptedBank(null)
                        setDecryptModalOpen(true)
                      }}
                    >
                      <Key className="size-3.5" />
                      View Decrypted Bank Credentials
                    </Button>

                    {/* Tribunal option for DRAFT or CONVERGENCE_VERIFIED */}
                    {(selectedOrder.status === disbursementConfig.orderStatuses.DRAFT ||
                      selectedOrder.status === disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED) &&
                      canTransformTribunal && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="w-full text-xs text-warning-600 hover:text-warning-700 hover:bg-warning-50 dark:hover:bg-warning-950/30"
                          onClick={() => {
                            setOrderToTribunal(selectedOrder)
                            setTribunalModalOpen(true)
                          }}
                        >
                          <Scale className="size-3.5 mr-1.5" />
                          Transform to Tribunal Deposit
                        </Button>
                      )}
                  </div>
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

          {/* Canonical Workflow Action Center & Unified Timeline (DEC-40) */}
          <GenericWorkflowActionCenter
            entityType={CHECKABLE_ENTITY_TYPES.DISBURSEMENT_ORDER}
            entityId={selectedOrder?.order_id || selectedProposalId}
            onActionSuccess={refreshAll}
          />

          <UnifiedWorkflowTimeline
            moduleCode={MODULE_CODES.DISBURSEMENT}
            entityType={CHECKABLE_ENTITY_TYPES.DISBURSEMENT_ORDER}
            entityId={selectedOrder?.order_id || selectedProposalId}
            defaultOpen={false}
            sortOrder="desc"
            showStepper={false}
          />
        </div>
      </div>

      {/* ─── Modals with Statutory Warnings & RBAC Gating ───────────────────── */}

      {/* Modal 1: Execute RTGS Payment / Bank Return Settlement */}
      <Dialog open={executeModalOpen} onOpenChange={setExecuteModalOpen}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Send className="size-5 text-brand" />
              {selectedOrder?.status === disbursementConfig.orderStatuses.RELEASED
                ? 'Acknowledge Bank Settlement & Debit Advice (ADR DEC-56)'
                : 'Generate Outbound Transmission File & Authorize RTGS'}
            </DialogTitle>
            <DialogDescription>
              Record bank transaction UTR numbers for order{' '}
              <span className="font-mono font-semibold">
                {selectedOrder?.order_no || selectedOrder?.order_id?.slice(0, 8)}
              </span>.
            </DialogDescription>
          </DialogHeader>

          {/* Statutory Warning Banner */}
          <Alert className="border-warning/30 bg-warning/10 text-warning-foreground py-2.5">
            <AlertTriangle className="size-4 text-warning" />
            <AlertTitle className="text-xs font-semibold">Statutory Financial Commitment Warning</AlertTitle>
            <AlertDescription className="text-xs">
              Settling this payment updates linked claims to <strong className="font-mono">Paid</strong> and permanently
              appends a tamper-evident SHA-256 hash-chain entry to the Form-D Ledger. This action commits public
              funds and cannot be undone.
            </AlertDescription>
          </Alert>

          {/* Order Summary & Quick Export Trigger */}
          <div className="flex items-center justify-between p-3 bg-muted/40 rounded-lg border">
            <div>
              <Label className="text-xs text-muted-foreground">Order Amount</Label>
              <div className="text-base font-bold font-mono text-success">
                {selectedOrder ? formatINR(Number(selectedOrder.total_amount || 0)) : '—'}
              </div>
              <div className="text-xs text-muted-foreground mt-0.5">
                Payee: {selectedOrder?.payee_type || 'INDIVIDUAL'}
                {selectedOrder?.lines?.length ? ` · ${selectedOrder.lines.length} lines` : ''}
              </div>
            </div>

            <Button
              size="sm"
              variant="outline"
              className="h-8 text-xs gap-1.5 border-primary/40 text-primary hover:bg-primary/10 font-medium"
              onClick={() => selectedOrder && handleExportRtgs(selectedOrder.order_id, selectedOrder.order_no)}
              disabled={!canExport || isExporting === selectedOrder?.order_id}
              title="Download RTGS bank batch CSV before bank transmission"
            >
              {isExporting === selectedOrder?.order_id ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Download className="size-3.5" />
              )}
              Export RTGS CSV
            </Button>
          </div>

          {/* Mode Switcher: Single UTR vs Bank Return CSV */}
          <div className="space-y-4 pt-1">
            <Tabs
              value={executionMode}
              onValueChange={(v) => setExecutionMode(v as 'single' | 'csv')}
              className="w-full"
            >
              <TabsList className="grid grid-cols-2 w-full h-9">
                <TabsTrigger value="single" className="text-xs">
                  Manual Single UTR
                </TabsTrigger>
                <TabsTrigger value="csv" className="text-xs flex items-center gap-1.5">
                  <FileSpreadsheet className="size-3.5" />
                  Bank Return CSV
                </TabsTrigger>
              </TabsList>

              {/* Mode A: Single Manual UTR */}
              <TabsContent value="single" className="space-y-3 pt-3">
                <div>
                  <Label htmlFor="rtgs_urn" className="text-xs font-medium">
                    RTGS UTR / URN Reference Number <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="rtgs_urn"
                    placeholder="e.g. SBIN002938491823"
                    value={rtgsUrn}
                    onChange={(e) => setRtgsUrn(e.target.value.toUpperCase())}
                    className="font-mono mt-1"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Must match the official 16 or 22-character UTR recorded on the bank debit advice.
                  </p>
                </div>
              </TabsContent>

              {/* Mode B: Bank Return CSV Upload / Bulk Settlement */}
              <TabsContent value="csv" className="space-y-3 pt-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-medium">Bank Return CSV File</Label>
                    <span className="text-xs text-muted-foreground">
                      Columns: Ref / Line ID, UTR Number, Status
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <Input
                      type="file"
                      accept=".csv,text/csv"
                      onChange={handleFileUpload}
                      className="text-xs file:text-xs file:h-7 file:mr-2 file:border-0 file:bg-primary file:text-primary-foreground file:rounded-sm hover:file:cursor-pointer"
                    />
                    {csvFileName && (
                      <Badge variant="secondary" className="font-mono text-xs whitespace-nowrap">
                        {csvFileName}
                      </Badge>
                    )}
                  </div>

                  <div className="pt-1">
                    <Label className="text-xs text-muted-foreground">Or Paste CSV Content Directly:</Label>
                    <Textarea
                      placeholder="Transaction Reference,UTR Number,Status&#10;TXN-1001-001,SBIN002938491823,SUCCESS&#10;TXN-1001-002,SBIN002938491824,PAID"
                      value={csvRawText}
                      onChange={(e) => handlePasteChange(e.target.value)}
                      className="mt-1 font-mono text-xs h-24"
                    />
                  </div>

                  {/* Parsed & Matched Preview */}
                  {parsedBankRecords.length > 0 && (
                    <div className="p-3 bg-muted/40 rounded-lg border space-y-2 text-xs">
                      <div className="flex items-center justify-between font-medium">
                        <span className="flex items-center gap-1.5">
                          <CheckCheck className="size-4 text-success" />
                          Parsed {parsedBankRecords.length} CSV Record{parsedBankRecords.length > 1 ? 's' : ''}
                        </span>
                        <Badge
                          variant={matchedSettlement.validCount > 0 ? 'default' : 'secondary'}
                          className="font-mono text-xs"
                        >
                          {matchedSettlement.validCount} Valid / {matchedSettlement.failedCount} Failed
                        </Badge>
                      </div>

                      {matchedSettlement.primaryUtr && (
                        <div className="text-xs text-muted-foreground flex items-center justify-between pt-1 border-t">
                          <span>Primary Batch UTR:</span>
                          <span className="font-mono font-semibold text-foreground">
                            {matchedSettlement.primaryUtr}
                          </span>
                        </div>
                      )}

                      {/* Preview Table of Matched Records */}
                      <div className="max-h-36 overflow-y-auto border rounded bg-background">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b bg-muted/50 text-left text-muted-foreground">
                              <th className="py-1 px-2 font-medium">Ref / Line</th>
                              <th className="py-1 px-2 font-medium">UTR Reference</th>
                              <th className="py-1 px-2 font-medium text-right">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y font-mono">
                            {matchedSettlement.matchedRecords.slice(0, 10).map((r, idx) => (
                              <tr key={idx} className="hover:bg-muted/30">
                                <td className="py-1 px-2 text-foreground font-sans">{r.ref_label}</td>
                                <td className="py-1 px-2 text-primary">{r.utr_reference || '—'}</td>
                                <td className="py-1 px-2 text-right">
                                  <Badge
                                    variant={r.is_success ? 'outline' : 'destructive'}
                                    className={`text-xs px-1 py-0 ${
                                      r.is_success ? 'bg-success/10 text-success border-success/30' : ''
                                    }`}
                                  >
                                    {r.status || (r.is_success ? 'SUCCESS' : 'FAILED')}
                                  </Badge>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {matchedSettlement.matchedRecords.length > 10 && (
                          <div className="py-1 text-center text-xs text-muted-foreground bg-muted/20">
                            + {matchedSettlement.matchedRecords.length - 10} more records
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </TabsContent>
            </Tabs>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => {
                setExecuteModalOpen(false)
                setCsvRawText('')
                setCsvFileName('')
                setParsedBankRecords([])
              }}
            >
              Cancel
            </Button>
            <Button
              className="bg-brand hover:bg-brand/90 text-white font-medium"
              onClick={handleConfirmExecution}
              disabled={
                isSubmittingExecution ||
                (executionMode === 'single'
                  ? !rtgsUrn.trim()
                  : matchedSettlement.matchedRecords.length === 0 || matchedSettlement.validCount === 0)
              }
            >
              {isSubmittingExecution && <Loader2 className="size-4 animate-spin mr-1.5" />}
              {executionMode === 'single'
                ? 'Confirm RTGS Execution'
                : `Submit Bulk Settlement (${matchedSettlement.validCount} records)`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal 2: Finance Concurrence / Approval */}
      <Dialog open={approveModalOpen} onOpenChange={setApproveModalOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="size-5 text-primary" />
              Finance Concurrence Gate (RFCTLARR §37/§38)
            </DialogTitle>
            <DialogDescription>
              Grant operational and financial approval for disbursement order{' '}
              <span className="font-mono font-semibold">
                {selectedOrderToApprove?.order_no || selectedOrderToApprove?.order_id}
              </span>.
            </DialogDescription>
          </DialogHeader>

          {/* Statutory Verification Notice */}
          <Alert className="border-info/30 bg-info/10 text-info-soft-foreground">
            <ShieldCheck className="size-4 text-info" />
            <AlertTitle className="text-xs font-semibold">Statutory Verification Requirement</AlertTitle>
            <AlertDescription className="text-xs">
              Under Section 37/38 of RFCTLARR 2013 and ECL Financial Rules, granting concurrence certifies that
              award computation, statutory solatium (100%), interest, and TDS deductions have been verified against
              the gazetted award schedule.
            </AlertDescription>
          </Alert>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-4 p-3 bg-muted/40 rounded-md">
              <div>
                <Label className="text-xs text-muted-foreground">Certified Amount</Label>
                <div className="text-lg font-bold font-mono text-primary">
                  {selectedOrderToApprove ? formatINR(Number(selectedOrderToApprove.total_amount || 0)) : '—'}
                </div>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Order Type</Label>
                <div className="text-sm font-semibold">{selectedOrderToApprove?.order_type}</div>
              </div>
            </div>

            <div>
              <Label htmlFor="approval_remarks" className="text-xs font-medium">
                Concurrence Remarks / Sanction Reference
              </Label>
              <Input
                id="approval_remarks"
                value={approvalRemarks}
                onChange={(e) => setApprovalRemarks(e.target.value)}
                className="mt-1"
                placeholder="e.g. Sanctioned per Area Finance Committee meeting minutes"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setApproveModalOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (selectedOrderToApprove) {
                  approveFinanceMutation.mutate(
                    { orderId: selectedOrderToApprove.order_id, remarks: approvalRemarks },
                    {
                      onSuccess: () => {
                        setApproveModalOpen(false)
                        setSelectedOrderToApprove(null)
                      },
                    }
                  )
                }
              }}
              disabled={!canApprove || approveFinanceMutation.isPending}
            >
              {approveFinanceMutation.isPending && <Loader2 className="size-4 animate-spin mr-1.5" />}
              Grant Concurrence
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal 3: Bank Scroll Reconciliation */}
      <Dialog open={reconcileModalOpen} onOpenChange={setReconcileModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="size-5 text-success" />
              Daily Bank Scroll Reconciliation
            </DialogTitle>
            <DialogDescription>
              Match daily treasury bank statement scroll against executed order{' '}
              <span className="font-mono font-semibold">{selectedOrder?.order_no || selectedOrder?.order_id}</span>.
            </DialogDescription>
          </DialogHeader>

          <Alert className="border-info/30 bg-info/10">
            <AlertDescription className="text-xs text-muted-foreground">
              Reconciliation finalizes the 6-state disbursement lifecycle. This seals the transaction record and
              confirms that funds have cleared the nodal bank account.
            </AlertDescription>
          </Alert>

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
                  reconcileMutation.mutate(
                    { orderId: selectedOrder.order_id, scrollRef: bankScrollRef },
                    {
                      onSuccess: () => {
                        setReconcileModalOpen(false)
                        setBankScrollRef('')
                      },
                    }
                  )
                }
              }}
              disabled={!bankScrollRef || !canReconcile || reconcileMutation.isPending}
            >
              {reconcileMutation.isPending && <Loader2 className="size-4 animate-spin mr-1.5" />}
              Confirm Reconciliation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal 4: Reverse Ledger Entry */}
      <Dialog open={reverseModalOpen} onOpenChange={setReverseModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-destructive flex items-center gap-2">
              <AlertTriangle className="size-5" />
              Cryptographic Form-D Reversal
            </DialogTitle>
            <DialogDescription>
              Append a signed negative compensatory entry for Form-D row{' '}
              <span className="font-mono font-semibold">{selectedLedgerEntry?.id?.slice(0, 8)}</span>.
            </DialogDescription>
          </DialogHeader>

          <Alert variant="destructive">
            <ShieldAlert className="size-4" />
            <AlertTitle className="text-xs font-semibold">Cryptographic Invariant Notice</AlertTitle>
            <AlertDescription className="text-xs">
              The original Form-D ledger row remains immutable in the SHA-256 chain. This action creates a negative
              balancing row with a new cryptographic hash. Permitted exclusively for bank scroll bounce or duplicate
              entry reversal.
            </AlertDescription>
          </Alert>

          <div className="space-y-4 py-2">
            <div>
              <Label htmlFor="reversal_reason" className="text-xs font-medium">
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
                  reverseLedgerMutation.mutate(
                    {
                      entryId: selectedLedgerEntry.id,
                      reason: reversalReason,
                    },
                    {
                      onSuccess: () => {
                        setReverseModalOpen(false)
                        setReversalReason('')
                      },
                    }
                  )
                }
              }}
              disabled={reversalReason.length < 5 || !canReverse || reverseLedgerMutation.isPending}
            >
              {reverseLedgerMutation.isPending && <Loader2 className="size-4 animate-spin mr-1.5" />}
              Append Reversal
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal 5: Decrypt Bank Details (PII Audited Access) */}
      <Dialog open={decryptModalOpen} onOpenChange={setDecryptModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Lock className="size-5 text-warning-500" />
              Decrypted Bank Account Credentials
            </DialogTitle>
            <DialogDescription>
              Sensitive financial PII for order{' '}
              <span className="font-mono font-semibold">{orderToDecrypt?.order_no || orderToDecrypt?.order_id}</span>.
            </DialogDescription>
          </DialogHeader>

          {/* Statutory PII Warning */}
          <Alert className="border-warning-500/30 bg-warning-500/10 text-warning-800 dark:text-warning-300">
            <Lock className="size-4 text-warning-500" />
            <AlertTitle className="text-xs font-semibold">Section 8(1)(j) RTI Act & Audit Log Notice</AlertTitle>
            <AlertDescription className="text-xs">
              Access to bank account numbers and IFSC codes is audited and restricted to authorized finance officers.
              Every decryption event is logged with your User ID and timestamp.
            </AlertDescription>
          </Alert>

          <div className="space-y-4 py-2">
            {!decryptedBank ? (
              <div className="text-center py-6 space-y-3">
                <p className="text-xs text-muted-foreground">
                  Credentials are encrypted with AES-256-GCM. Click below to verify authorization and decrypt.
                </p>
                <Button
                  onClick={() => {
                    if (orderToDecrypt) {
                      decryptBankMutation.mutate(orderToDecrypt.order_id, {
                        onSuccess: (data) => setDecryptedBank(data),
                      })
                    }
                  }}
                  disabled={!canDecryptBank || decryptBankMutation.isPending}
                  className="gap-2"
                >
                  {decryptBankMutation.isPending ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Key className="size-4" />
                  )}
                  Decrypt PII Credentials
                </Button>
              </div>
            ) : (
              <div className="space-y-3 p-3 bg-muted/40 rounded-lg text-xs">
                <div>
                  <Label className="text-xs text-muted-foreground">Bank Name</Label>
                  <div className="font-medium text-sm">{decryptedBank.bank_name || '—'}</div>
                </div>

                <div>
                  <Label className="text-xs text-muted-foreground">Branch</Label>
                  <div className="font-medium text-sm">{decryptedBank.branch || '—'}</div>
                </div>

                <div className="pt-2 border-t">
                  <div className="flex items-center justify-between">
                    <div>
                      <Label className="text-xs text-muted-foreground">Account Number</Label>
                      <div className="font-mono text-base font-bold text-foreground">
                        {decryptedBank.account_number}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs gap-1"
                      onClick={() => handleCopy(decryptedBank.account_number, 'Account Number')}
                    >
                      {copiedField === 'Account Number' ? (
                        <Check className="size-3 text-success" />
                      ) : (
                        <Copy className="size-3" />
                      )}
                      Copy
                    </Button>
                  </div>
                </div>

                <div className="pt-2 border-t">
                  <div className="flex items-center justify-between">
                    <div>
                      <Label className="text-xs text-muted-foreground">IFSC Code</Label>
                      <div className="font-mono text-base font-bold text-foreground">{decryptedBank.ifsc}</div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs gap-1"
                      onClick={() => handleCopy(decryptedBank.ifsc, 'IFSC Code')}
                    >
                      {copiedField === 'IFSC Code' ? (
                        <Check className="size-3 text-success" />
                      ) : (
                        <Copy className="size-3" />
                      )}
                      Copy
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDecryptModalOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal 6: Transform to Tribunal (Judicial Deposit) */}
      <Dialog open={tribunalModalOpen} onOpenChange={setTribunalModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-warning-600 dark:text-warning-400">
              <Scale className="size-5" />
              Transform to Tribunal Judicial Deposit
            </DialogTitle>
            <DialogDescription>
              Divert compensation for disputed order{' '}
              <span className="font-mono font-semibold">{orderToTribunal?.order_no || orderToTribunal?.order_id}</span>{' '}
              to the competent authority.
            </DialogDescription>
          </DialogHeader>

          {/* Statutory Tribunal Warning */}
          <Alert className="border-warning-500/30 bg-warning-500/10 text-warning-800 dark:text-warning-300">
            <Building2 className="size-4 text-warning-500" />
            <AlertTitle className="text-xs font-semibold">RFCTLARR §77 / LA Act §31(2) Judicial Deposit</AlertTitle>
            <AlertDescription className="text-xs">
              When title, apportionment, or legal heir disputes arise, compensation cannot be disbursed directly to
              private parties. Transforming this order strips individual payee credentials and re-routes payment to
              the District Court / LARR Authority deposit account.
            </AlertDescription>
          </Alert>

          <div className="space-y-4 py-2 text-xs">
            <div>
              <Label className="text-xs text-muted-foreground">Disputed Order Amount</Label>
              <div className="text-base font-bold font-mono text-foreground">
                {orderToTribunal ? formatINR(Number(orderToTribunal.total_amount || 0)) : '—'}
              </div>
            </div>

            <div>
              <Label htmlFor="court_select" className="text-xs font-medium">
                Competent Court / Land Acquisition Tribunal <span className="text-destructive">*</span>
              </Label>
              <select
                id="court_select"
                value={tribunalCourtId}
                onChange={(e) => setTribunalCourtId(e.target.value)}
                className="w-full h-9 mt-1 px-2.5 rounded-md border border-input bg-background text-xs"
              >
                {TRIBUNAL_COURTS.map((court) => (
                  <option key={court.id} value={court.id}>
                    {court.name} ({court.account})
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground mt-1">
                Selected Court UUID: <span className="font-mono">{tribunalCourtId}</span>
              </p>
            </div>

            <div>
              <Label htmlFor="tribunal_reason" className="text-xs font-medium">
                Statutory Dispute Ground / Case Reference <span className="text-destructive">*</span>
              </Label>
              <Input
                id="tribunal_reason"
                value={tribunalReason}
                onChange={(e) => setTribunalReason(e.target.value)}
                placeholder="e.g. Title dispute under RFCTLARR §77 / LARR Authority Case 44/2026"
                className="mt-1"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setTribunalModalOpen(false)}>
              Cancel
            </Button>
            <Button
              className="bg-warning-600 hover:bg-warning-700 text-white"
              onClick={() => {
                if (orderToTribunal && tribunalCourtId && tribunalReason.length >= 5) {
                  transformTribunalMutation.mutate(
                    {
                      orderId: orderToTribunal.order_id,
                      courtId: tribunalCourtId,
                      reason: tribunalReason,
                    },
                    {
                      onSuccess: () => {
                        setTribunalModalOpen(false)
                        setOrderToTribunal(null)
                      },
                    }
                  )
                }
              }}
              disabled={
                !canTransformTribunal ||
                !tribunalCourtId ||
                tribunalReason.length < 5 ||
                transformTribunalMutation.isPending
              }
            >
              {transformTribunalMutation.isPending && <Loader2 className="size-4 animate-spin mr-1.5" />}
              Transform to Tribunal
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal 7: Create Payment Order */}
      <Dialog open={createOrderModalOpen} onOpenChange={setCreateOrderModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Plus className="size-5 text-primary" />
              Create Disbursement Payment Order
            </DialogTitle>
            <DialogDescription>
              Initiate a payment order for the active proposal under the 6-state lifecycle.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <Label className="text-xs text-muted-foreground">Proposal</Label>
              <div className="font-medium text-sm font-mono">
                {currentProposal?.proposal_code ||
                 currentProposal?.title ||
                 selectedProposalId || 'None'}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="order_type_select" className="text-xs">
                  Order Type <span className="text-destructive">*</span>
                </Label>
                <select
                  id="order_type_select"
                  value={newOrderType}
                  onChange={(e) => setNewOrderType(e.target.value)}
                  className="w-full h-9 mt-1 px-2.5 rounded-md border border-input bg-background text-xs"
                >
                  <option value={disbursementConfig.orderTypes.LAND}>LAND_COMPENSATION</option>
                  <option value={disbursementConfig.orderTypes.RNR}>RNR_COMPENSATION</option>
                  <option value={disbursementConfig.orderTypes.COMBINED}>COMBINED</option>
                  <option value={disbursementConfig.orderTypes.ANNUITY}>ANNUITY_DISBURSEMENT</option>
                  <option value={disbursementConfig.orderTypes.COLLECTOR_DEPOSIT}>COLLECTOR_DEPOSIT (Section 38)</option>
                </select>
              </div>

              <div>
                <Label htmlFor="payee_type_select" className="text-xs">
                  Payee Type <span className="text-destructive">*</span>
                </Label>
                <select
                  id="payee_type_select"
                  value={newPayeeType}
                  onChange={(e) => {
                    const val = e.target.value
                    setNewPayeeType(val)
                    if (val === 'COLLECTOR_ESCROW') {
                      setNewOrderType(disbursementConfig.orderTypes.COLLECTOR_DEPOSIT)
                    }
                  }}
                  className="w-full h-9 mt-1 px-2.5 rounded-md border border-input bg-background text-xs"
                >
                  <option value={disbursementConfig.payeeTypes.INDIVIDUAL}>CITIZEN (Individual)</option>
                  <option value={disbursementConfig.payeeTypes.LEGAL_HEIR}>LEGAL_HEIR</option>
                  <option value={disbursementConfig.payeeTypes.GOVERNMENT}>GOVERNMENT (State Dept)</option>
                  <option value={disbursementConfig.payeeTypes.INSTITUTIONAL}>INSTITUTIONAL (CAMPA/NPV)</option>
                  <option value={disbursementConfig.payeeTypes.COLLECTOR_ESCROW}>COLLECTOR_ESCROW (S-38 Deposit)</option>
                  <option value={disbursementConfig.payeeTypes.TRIBUNAL}>TRIBUNAL (Judicial Deposit)</option>
                </select>
              </div>
            </div>

            <div>
              <Label htmlFor="new_order_amount" className="text-xs">
                Total Compensation Amount (₹) <span className="text-destructive">*</span>
              </Label>
              <Input
                id="new_order_amount"
                type="number"
                value={newOrderAmount}
                onChange={(e) => setNewOrderAmount(e.target.value)}
                className="mt-1"
              />
            </div>

            {/* Dynamic Payee Selection: CITIZEN vs GOVERNMENT/INSTITUTIONAL vs COLLECTOR_ESCROW */}
            {(newPayeeType === disbursementConfig.payeeTypes.INDIVIDUAL ||
              newPayeeType === disbursementConfig.payeeTypes.LEGAL_HEIR) && (
              <div className="space-y-2 pt-2 border-t">
                <Label className="text-xs font-medium">Select Beneficiary Claimant / Citizen</Label>
                <Input
                  placeholder="Filter claimants by name, PAN or claim ID..."
                  value={claimantSearchQuery}
                  onChange={(e) => setClaimantSearchQuery(e.target.value)}
                  className="h-8 text-xs"
                />
                <div className="max-h-36 overflow-y-auto rounded border divide-y bg-muted/20">
                  {claimsData
                    .filter((c: any) => {
                      if (!claimantSearchQuery) return true
                      const q = claimantSearchQuery.toLowerCase()
                      return (
                        c.name?.toLowerCase().includes(q) ||
                        c.citizen_name?.toLowerCase().includes(q) ||
                        c.pan?.toLowerCase().includes(q) ||
                        c.id?.toLowerCase().includes(q) ||
                        c.khatian_no?.toLowerCase().includes(q) ||
                        c.plot_no?.toLowerCase().includes(q)
                      )
                    })
                    .slice(0, 15)
                    .map((c: any) => {
                      const citizenId = c.citizen_id || c.id
                      const isSelected = newCitizenUuid === citizenId
                      return (
                        <div
                          key={c.id}
                          className={`p-2 text-xs flex items-center justify-between cursor-pointer hover:bg-muted/60 ${
                            isSelected ? 'bg-primary/10 border-l-2 border-primary' : ''
                          }`}
                          onClick={() => {
                            setNewCitizenUuid(citizenId)
                            if (c.compensation_amount || c.total_amount) {
                              setNewOrderAmount(String(c.compensation_amount || c.total_amount))
                            }
                          }}
                        >
                          <div>
                            <div className="font-semibold text-foreground">
                              {c.name || c.citizen_name || 'Claimant'}{' '}
                              {c.pan ? <span className="font-mono text-muted-foreground font-normal">({c.pan})</span> : ''}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              Khatian: {c.khatian_no || '—'} · Plot: {c.plot_no || '—'} · Claim ID: {c.id?.slice(0, 8)}
                            </div>
                          </div>
                          {isSelected && <Check className="size-4 text-primary" />}
                        </div>
                      )
                    })}
                </div>
                {newCitizenUuid && (
                  <p className="text-xs text-success">
                    Selected Payee Citizen ID: <span className="font-mono">{newCitizenUuid}</span>
                  </p>
                )}
              </div>
            )}

            {(newPayeeType === disbursementConfig.payeeTypes.GOVERNMENT ||
              newPayeeType === disbursementConfig.payeeTypes.INSTITUTIONAL) && (
              <div className="space-y-3 pt-2 border-t">
                <div>
                  <Label htmlFor="inst_dept_select" className="text-xs font-medium">
                    Institutional / Department Payee <span className="text-destructive">*</span>
                  </Label>
                  <select
                    id="inst_dept_select"
                    value={selectedDeptCode}
                    onChange={(e) => {
                      const code = e.target.value
                      setSelectedDeptCode(code)
                      const dept = INSTITUTIONAL_DEPTS.find((d) => d.code === code)
                      if (dept) {
                        setDeptName(dept.name)
                        setDeptBankIfsc(dept.ifsc)
                        setDeptAccountNo(dept.account)
                      }
                    }}
                    className="w-full h-9 mt-1 px-2.5 rounded-md border border-input bg-background text-xs"
                  >
                    {INSTITUTIONAL_DEPTS.map((dept) => (
                      <option key={dept.code} value={dept.code}>
                        {dept.name} ({dept.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="challan_ref" className="text-xs">
                      Treasury Challan Ref <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="challan_ref"
                      placeholder="e.g. CHLN-2026-WB-9821"
                      value={deptChallanRef}
                      onChange={(e) => setDeptChallanRef(e.target.value)}
                      className="mt-1 text-xs"
                    />
                  </div>
                  <div>
                    <Label htmlFor="sanction_ref" className="text-xs">
                      MoEFCC / Sanction Ref <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="sanction_ref"
                      placeholder="e.g. MOEFCC/FC/2026/04-A"
                      value={deptSanctionRef}
                      onChange={(e) => setDeptSanctionRef(e.target.value)}
                      className="mt-1 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 p-2 rounded bg-muted/40 border">
                  <div>
                    <Label className="text-xs text-muted-foreground">Bank IFSC</Label>
                    <div className="font-mono text-xs font-semibold">{deptBankIfsc}</div>
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">Statutory Account No</Label>
                    <div className="font-mono text-xs font-semibold">{deptAccountNo}</div>
                  </div>
                </div>
              </div>
            )}

            {newPayeeType === disbursementConfig.payeeTypes.COLLECTOR_ESCROW && (
              <div className="space-y-3 pt-2 border-t">
                <Alert className="border-primary/30 bg-primary/10 text-primary py-2">
                  <AlertTitle className="text-xs font-semibold">RFCTLARR 2013 §38 Pre-Deposit</AlertTitle>
                  <AlertDescription className="text-xs">
                    Advance statutory compensation deposited with Land Acquisition Collector / State Treasury to unlock lawful physical possession prior to individual apportionment.
                  </AlertDescription>
                </Alert>

                <div>
                  <Label htmlFor="collector_treasury" className="text-xs font-medium">
                    District Land Acquisition Collector Treasury Code
                  </Label>
                  <Input
                    id="collector_treasury"
                    value={collectorTreasuryCode}
                    onChange={(e) => setCollectorTreasuryCode(e.target.value)}
                    className="mt-1 font-mono text-xs"
                  />
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOrderModalOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (selectedProposalId && Number(newOrderAmount) > 0) {
                  const isDept =
                    newPayeeType === disbursementConfig.payeeTypes.GOVERNMENT ||
                    newPayeeType === disbursementConfig.payeeTypes.INSTITUTIONAL

                  createOrderMutation.mutate(
                    {
                      proposal_id: selectedProposalId,
                      order_type: newOrderType as any,
                      payee_type: newPayeeType as any,
                      total_amount: Number(newOrderAmount),
                      payee_citizen: isDept || newPayeeType === 'COLLECTOR_ESCROW' ? null : (newCitizenUuid || null),
                      payee_dept_code: isDept ? selectedDeptCode : (newPayeeType === 'COLLECTOR_ESCROW' ? collectorTreasuryCode : null),
                      challan_ref: isDept ? deptChallanRef : null,
                      sanction_ref: isDept ? deptSanctionRef : null,
                      account_details: isDept
                        ? {
                            bank_name: deptName,
                            ifsc: deptBankIfsc,
                            account_number: deptAccountNo,
                          }
                        : null,
                    },
                    {
                      onSuccess: () => {
                        setCreateOrderModalOpen(false)
                        setNewOrderAmount('100000')
                        setNewCitizenUuid('')
                        setDeptChallanRef('')
                        setDeptSanctionRef('')
                      },
                    }
                  )
                }
              }}
              disabled={
                !canCreateOrder ||
                !selectedProposalId ||
                Number(newOrderAmount) <= 0 ||
                createOrderMutation.isPending
              }
            >
              {createOrderMutation.isPending && <Loader2 className="size-4 animate-spin mr-1.5" />}
              Create Order
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal 8: Transfer Annuity Successor */}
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
              <Label htmlFor="successor_citizen_select" className="text-xs font-medium">
                Designated Legal Heir / PAF Family Member <span className="text-destructive">*</span>
              </Label>
              <Input
                placeholder="Search heir by name, PAN or ID..."
                value={heirSearchQuery}
                onChange={(e) => setHeirSearchQuery(e.target.value)}
                className="mt-1 h-8 text-xs"
              />
              <div className="max-h-32 overflow-y-auto rounded border divide-y bg-muted/20 mt-1.5">
                {claimsData
                  .filter((c: any) => {
                    if (!heirSearchQuery) return true
                    const q = heirSearchQuery.toLowerCase()
                    return (
                      c.name?.toLowerCase().includes(q) ||
                      c.citizen_name?.toLowerCase().includes(q) ||
                      c.pan?.toLowerCase().includes(q) ||
                      c.id?.toLowerCase().includes(q)
                    )
                  })
                  .slice(0, 10)
                  .map((c: any) => {
                    const cid = c.citizen_id || c.id
                    const isSelected = successorCitizenId === cid
                    return (
                      <div
                        key={c.id}
                        className={`p-2 text-xs flex items-center justify-between cursor-pointer hover:bg-muted/60 ${
                          isSelected ? 'bg-primary/10 border-l-2 border-primary' : ''
                        }`}
                        onClick={() => setSuccessorCitizenId(cid)}
                      >
                        <div>
                          <div className="font-semibold text-foreground">
                            {c.name || c.citizen_name || 'Heir / PAF Member'}{' '}
                            {c.pan ? <span className="font-mono text-muted-foreground font-normal">({c.pan})</span> : ''}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            Citizen ID: {cid?.slice(0, 8)}... · Khatian: {c.khatian_no || '—'}
                          </div>
                        </div>
                        {isSelected && <Check className="size-4 text-primary" />}
                      </div>
                    )
                  })}
              </div>
              {successorCitizenId ? (
                <p className="text-xs text-success mt-1">
                  Selected Successor ID: <span className="font-mono">{successorCitizenId}</span>
                </p>
              ) : (
                <p className="text-xs text-muted-foreground mt-1">
                  Or manual ID:{' '}
                  <input
                    placeholder="UUID..."
                    value={successorCitizenId}
                    onChange={(e) => setSuccessorCitizenId(e.target.value)}
                    className="font-mono bg-transparent border-b border-input focus:outline-none text-xs px-1"
                  />
                </p>
              )}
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
              onClick={() =>
                transferSuccessorMutation.mutate(
                  {
                    schedule_id: selectedScheduleId,
                    successor_citizen_id: successorCitizenId,
                    board_reference: successorBoardRef,
                    reason: successorReason,
                  },
                  {
                    onSuccess: () => {
                      setSuccessorModalOpen(false)
                      setSelectedScheduleId('')
                      setSuccessorCitizenId('')
                      setSuccessorBoardRef('')
                      setSuccessorReason('')
                    },
                  }
                )
              }
              disabled={
                !successorCitizenId ||
                !successorBoardRef ||
                successorReason.length < 5 ||
                !canManageAnnuity ||
                transferSuccessorMutation.isPending
              }
            >
              {transferSuccessorMutation.isPending && <Loader2 className="size-4 animate-spin mr-1.5" />}
              Transfer Successor
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal 9: Create Annuity Schedule */}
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
                Beneficiary Claimant / Citizen (Optional)
              </Label>
              <select
                id="citizen_id"
                value={newCitizenId}
                onChange={(e) => setNewCitizenId(e.target.value)}
                className="w-full h-9 mt-1 px-2.5 rounded-md border border-input bg-background text-xs"
              >
                <option value="">Select from registered claimants...</option>
                {claimsData.map((c: any) => {
                  const cid = c.citizen_id || c.id
                  return (
                    <option key={c.id} value={cid}>
                      {c.name || c.citizen_name || 'Claimant'} ({c.pan || 'NO-PAN'}) - Plot {c.plot_no || '—'}
                    </option>
                  )
                })}
              </select>
              {newCitizenId && (
                <p className="text-xs text-muted-foreground mt-1">
                  Selected Citizen ID: <span className="font-mono">{newCitizenId}</span>
                </p>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateAnnuityModalOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() =>
                createAnnuityMutation.mutate(
                  {
                    award_line_id: newAwardLineId,
                    monthly_amount: Number(newMonthlyAmount),
                    total_months: Number(newTotalMonths),
                    start_date: newStartDate,
                    current_payee_citizen: newCitizenId || null,
                  },
                  {
                    onSuccess: () => {
                      setCreateAnnuityModalOpen(false)
                      setNewAwardLineId('')
                    },
                  }
                )
              }
              disabled={
                !newAwardLineId ||
                Number(newMonthlyAmount) <= 0 ||
                !canManageAnnuity ||
                createAnnuityMutation.isPending
              }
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
