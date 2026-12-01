'use client'

import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { DataTable, type Column } from '@/shared/components/coalrr/DataTable'
import { SectionCard } from '@/shared/components/coalrr/SectionCard'
import { CollapsibleSectionCard } from '@/shared/components/coalrr/CollapsibleSectionCard'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/shared/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/components/ui/alert-dialog'
import { formatINR } from '@/lib/utils/formatters'
import {
  formatPlotHumanReadable,
  formatKhatianHumanReadable,
  formatPlotKhRef,
} from '@/shared/utils/plot.utils'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { AddPayrollLineSchema } from '@/shared/schemas/compensation-payroll.schema'
import { PAN_LAST4_LENGTH } from '@/shared/schemas/compensation-payroll.schema'
import { validateForm, type FieldErrors } from '@/shared/utils/zod-validation'
import { toast } from 'sonner'
import { WORKFLOW_STAGE, dbValueToWorkflowStage } from '@/core/config/workflow-stages'
import {
  Plus,
  Trash2,
  Lock,
  FileSpreadsheet,
  Info,
  AlertTriangle,
  ShieldCheck,
  CreditCard,
} from 'lucide-react'
import { EntityFileManagerTrigger } from '@/shared/components/coalrr/file-manager/EntityFileManagerTrigger'

interface PayrollLine {
  id: string
  landowner_name?: string
  plot_reference?: string
  plot_no?: string
  khatian_no?: string | null
  own_share_acres?: string | number
  payee_pan_last4?: string | null
  payee_pan_hash?: string | null
  owner_id?: string | null
  land_value: string | number
  asset_value: string | number
  solatium_amount: string | number
  escalation_amount: string | number
  total_award: string | number
  years_since_notification?: number
  formula_snapshot?: string
  rate_snapshot?: any
  share_reg_id?: string
}

interface PayrollPayeeLinesProps {
  payroll: {
    id: string
    proposal_id?: string | null
    state: string
    multiplication_factor: string | number
    landowner_count: number
    total_award: string | number
    lines?: PayrollLine[]
  }
}

export function PayrollPayeeLinesTab({ payroll }: PayrollPayeeLinesProps) {
  const t = useAppTranslation('payroll_builder')
  const qc = useQueryClient()
  const isDrafting = dbValueToWorkflowStage(payroll.state) === WORKFLOW_STAGE.DRAFTING

  // Inspect formula modal state
  const [inspectLine, setInspectLine] = React.useState<PayrollLine | null>(null)

  // Delete confirmation: line pending user confirmation before the irreversible
  // statutory-line delete fires (removes the accidental one-click data loss).
  const [lineToDelete, setLineToDelete] = React.useState<PayrollLine | null>(null)

  // Bank account & verification proof modal state
  const [bankModalLine, setBankModalLine] = React.useState<PayrollLine | null>(null)

  // Add line modal / eligible share picker state
  const [pickerOpen, setPickerOpen] = React.useState(false)
  const [selectedShare, setSelectedShare] = React.useState<any | null>(null)
  const [customForm, setCustomForm] = React.useState({
    landowner_name: '',
    plot_reference: '',
    land_value: '',
    asset_value: '',
    own_share_acres: '',
    payee_pan_last4: '',
    owner_id: '',
    years_since_notification: 2,
  })

  // Two-way validation: inline errors parsed with the SHARED AddPayrollLineSchema
  // (the same schema AddPayrollLineUseCase runs server-side).
  const [fieldErrors, setFieldErrors] = React.useState<FieldErrors>({})

  // Eligible shares query
  const { data: eligibleShares, isLoading: sharesLoading } = useQuery({
    queryKey: ['eligible-shares', payroll.proposal_id],
    queryFn: async () => {
      if (!payroll.proposal_id) return []
      const res = await fetch(`/api/payrolls/eligible-shares?proposal_id=${payroll.proposal_id}`)
      if (!res.ok) throw new Error(t('payees_shares_error', 'Failed to load eligible shares'))
      return res.json()
    },
    enabled: pickerOpen && !!payroll.proposal_id,
  })

  // Add Line Mutation
  const addLine = useMutation({
    mutationFn: async (payload: any) => {
      const res = await fetch(`/api/payrolls/${payroll.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'add_line', ...payload }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || t('payees_add_error', 'Failed to add payee line'))
      return data
    },
    onSuccess: (data) => {
      toast.success(t('payees_added', 'Payee line added successfully'), {
        // PATCH /api/payrolls/[id] returns the created PayrollLine object directly (no wrapper)
        description: t('payees_added_desc', { amount: formatINR(data.total_award) }, 'Award amount: {amount}'),
      })
      qc.invalidateQueries({ queryKey: ['payroll', payroll.id] })
      qc.invalidateQueries({ queryKey: ['payrolls'] })
      setPickerOpen(false)
      setSelectedShare(null)
      setCustomForm({ landowner_name: '', plot_reference: '', land_value: '', asset_value: '', own_share_acres: '', payee_pan_last4: '', owner_id: '', years_since_notification: 2 })
      setFieldErrors({})
    },
    onError: (e: Error) => {
      toast.error(t('payees_add_error_title', 'Could not add payee line'), { description: e.message })
    },
  })

  // Delete Line Mutation
  const deleteLine = useMutation({
    mutationFn: async (lineId: string) => {
      const res = await fetch(`/api/payrolls/${payroll.id}/lines/${lineId}`, {
        method: 'DELETE',
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || t('payees_delete_error', 'Failed to delete payee line'))
      return data
    },
    onSuccess: () => {
      toast.success(t('payees_removed', 'Payee line removed from batch'))
      qc.invalidateQueries({ queryKey: ['payroll', payroll.id] })
      qc.invalidateQueries({ queryKey: ['payrolls'] })
    },
    onError: (e: Error) => {
      toast.error(t('payees_delete_error_title', 'Could not delete payee line'), { description: e.message })
    },
  })

  const columns: Column<PayrollLine>[] = [
    {
      key: 'landowner_name',
      header: t('col_payee', 'Payee / Landowner'),
      sortable: true,
      render: (r) => (
        <div>
          <div className="font-semibold text-foreground flex items-center gap-1.5">
            {r.landowner_name || t('unnamed_payee', 'Unnamed Payee')}
            {r.payee_pan_last4 && (
              <Badge variant="secondary" className="font-mono text-xs px-1 py-0">
                {t('pan_badge', { last4: r.payee_pan_last4 }, 'PAN: ••••{last4}')}
              </Badge>
            )}
          </div>
          <span className="text-xs text-muted-foreground font-mono">
            {r.plot_reference ||
              (r.plot_no
                ? formatPlotKhRef({
                    plotNo: r.plot_no,
                    khatianNo: r.khatian_no,
                  })
                : t('no_plot_ref', 'No plot ref'))}
          </span>
        </div>
      ),
    },
    {
      key: 'own_share_acres',
      header: t('col_acres', 'Acres'),
      align: 'right',
      sortable: true,
      render: (r) => (
        <span className="font-mono text-xs">
          {r.own_share_acres ? Number(r.own_share_acres).toFixed(4) : '-'}
        </span>
      ),
    },
    {
      key: 'land_value',
      header: t('col_land_value', 'Land Value'),
      align: 'right',
      sortable: true,
      render: (r) => <span className="tabular-nums font-mono text-xs">{formatINR(r.land_value)}</span>,
    },
    {
      key: 'asset_value',
      header: t('col_asset_value', 'Asset Value'),
      align: 'right',
      sortable: true,
      render: (r) => <span className="tabular-nums font-mono text-xs">{formatINR(r.asset_value)}</span>,
    },
    {
      key: 'solatium_amount',
      header: t('col_solatium', 'Solatium'),
      align: 'right',
      render: (r) => (
        <span className="tabular-nums font-mono text-xs text-info-soft-foreground font-medium">
          {formatINR(r.solatium_amount)}
        </span>
      ),
    },
    {
      key: 'escalation_amount',
      header: t('col_escalation', 'Escalation'),
      align: 'right',
      render: (r) => (
        <span className="tabular-nums font-mono text-xs text-warning font-medium">
          {formatINR(r.escalation_amount)}
        </span>
      ),
    },
    {
      key: 'total_award',
      header: t('col_total_award', 'Total Award'),
      align: 'right',
      sortable: true,
      render: (r) => (
        <span className="tabular-nums font-bold text-sm text-success-soft-foreground dark:text-success-soft-foreground">
          {formatINR(r.total_award)}
        </span>
      ),
    },
    {
      key: 'bank_account',
      header: t('bank.col_bank_status', 'Bank Account & Proof'),
      align: 'center',
      render: (r) => (
        <PayeeBankCell line={r} onOpen={() => setBankModalLine(r)} />
      ),
    },
    {
      key: '_actions',
      header: t('col_actions', 'Actions'),
      align: 'right',
      render: (r) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7 text-muted-foreground hover:text-primary"
            onClick={() => setInspectLine(r)}
            title={t('inspect_title_attr', 'Inspect statutory formula & rate breakdown')}
          >
            <Info className="h-3.5 w-3.5" />
          </Button>
          {isDrafting ? (
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-muted-foreground hover:text-destructive"
              onClick={() => setLineToDelete(r)}
              disabled={deleteLine.isPending}
              title={t('remove_line_title', 'Remove payee line')}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          ) : (
            <span title={t('locked_title', 'Locked after drafting stage')}>
              <Lock className="h-3 w-3 text-muted-foreground/30" />
            </span>
          )}
        </div>
      ),
    },
  ]

  const lines = payroll.lines || []

  return (
    <div className="space-y-4">
      {/* Table Card */}
      <SectionCard
        title={t('payees_schedule_title', 'Compensation Payee Schedule')}
        icon={FileSpreadsheet}
        description={t('payees_schedule_desc', { count: lines.length, total: formatINR(payroll.total_award) }, '{count} payees in this batch totaling {total}')}
        action={
          isDrafting ? (
            <Button
              size="sm"
              onClick={() => {
                setPickerOpen(true)
                setFieldErrors({})
              }}
              className="bg-brand hover:bg-brand/90 text-xs h-8"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              {t('payees_add_claim', 'Add Payee Claim')}
            </Button>
          ) : (
            <Badge variant="outline" className="text-xs">
              {t('payees_batch_locked', { state: payroll.state }, 'Batch Locked ({state})')}
            </Badge>
          )
        }
      >
        <DataTable
          columns={columns}
          data={lines}
          getRowId={(r) => r.id}
          pageSize={10}
          emptyMessage={t('payees_empty', 'No payees added to this compensation payroll yet.')}
        />

        {lines.length > 0 && (
          <div className="mt-4 flex items-center justify-between rounded-lg bg-success-soft/70 p-3 border border-success dark:bg-success-soft/30 dark:border-success">
            <div>
              <span className="text-xs font-semibold text-success-soft-foreground">
                {t('payees_grand_total', 'Audited Batch Grand Total')}
              </span>
              <p className="text-xs text-success-soft-foreground/80 dark:text-success">
                {t('payees_grand_total_desc', 'Guaranteed zero double-compensation verified via Share Register (M28)')}
              </p>
            </div>
            <span className="text-xl font-bold tabular-nums text-success-soft-foreground dark:text-success-soft-foreground">
              {formatINR(payroll.total_award)}
            </span>
          </div>
        )}
      </SectionCard>

      {/* Formula & Rate Inspector Dialog */}
      <Dialog open={!!inspectLine} onOpenChange={(open) => !open && setInspectLine(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-success" />
              {t('inspect_title', 'Statutory Calculation Audit')}
            </DialogTitle>
            <DialogDescription>
              {t('inspect_desc', 'Authoritative mathematical trace and rate snapshot locked for this payee line.')}
            </DialogDescription>
          </DialogHeader>
          {inspectLine && (
            <div className="space-y-4 py-2">
              <div className="rounded-lg border bg-muted/20 p-3 space-y-1 text-xs">
                <div className="flex justify-between font-medium">
                  <span>{t('inspect_payee_name', 'Payee Name:')}</span>
                  <span className="font-semibold text-foreground">{inspectLine.landowner_name}</span>
                </div>
                <div className="flex justify-between font-medium">
                  <span>{t('inspect_plot_ref', 'Plot Reference:')}</span>
                  <span className="font-mono text-foreground">{inspectLine.plot_reference}</span>
                </div>
                <div className="flex justify-between font-medium">
                  <span>{t('inspect_total_award', 'Total Award:')}</span>
                  <span className="font-mono font-bold text-success text-sm">
                    {formatINR(inspectLine.total_award)}
                  </span>
                </div>
              </div>

              {/* Financial Component Breakdown Grid */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded border bg-card p-2">
                  <span className="text-muted-foreground block text-xs ">Land Base Value:</span>
                  <span className="font-mono font-bold text-foreground">{formatINR(inspectLine.land_value)}</span>
                </div>
                <div className="rounded border bg-card p-2">
                  <span className="text-muted-foreground block text-xs ">Asset Valuation:</span>
                  <span className="font-mono font-bold text-foreground">{formatINR(inspectLine.asset_value)}</span>
                </div>
                <div className="rounded border bg-card p-2">
                  <span className="text-muted-foreground block text-xs ">Solatium Component:</span>
                  <span className="font-mono font-bold text-foreground">{formatINR(inspectLine.solatium_amount)}</span>
                </div>
                <div className="rounded border bg-card p-2">
                  <span className="text-muted-foreground block text-xs ">Escalation Interest:</span>
                  <span className="font-mono font-bold text-foreground">{formatINR(inspectLine.escalation_amount)}</span>
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {t('inspect_formula', 'Statutory Formula Applied')}
                </Label>
                <div className="rounded-md border bg-card p-2.5 font-mono text-xs text-foreground/90 whitespace-pre-wrap">
                  {inspectLine.formula_snapshot || t('inspect_formula_default', 'Standard statutory formula: (Land × MF) + Assets + Solatium + Escalation')}
                </div>
              </div>

              {inspectLine.rate_snapshot && (
                <div className="space-y-1">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {t('inspect_snapshot', 'Statutory Rate Configuration')}
                  </Label>
                  <div className="rounded-md border bg-card p-2.5 text-xs space-y-1.5 font-mono">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Solatium Rate:</span>
                      <span className="font-bold text-foreground">
                        {inspectLine.rate_snapshot.solatium_rate_pct != null
                          ? `${inspectLine.rate_snapshot.solatium_rate_pct}%`
                          : '-'}
                        {inspectLine.rate_snapshot.solatium_statute ? ` (${inspectLine.rate_snapshot.solatium_statute})` : ''}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Escalation Rate:</span>
                      <span className="font-bold text-foreground">
                        {inspectLine.rate_snapshot.escalation_rate_pct != null
                          ? `${inspectLine.rate_snapshot.escalation_rate_pct}% p.a.`
                          : '-'}
                        {inspectLine.rate_snapshot.years != null
                          ? ` × ${inspectLine.rate_snapshot.years} yrs`
                          : ''}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Multiplication Factor:</span>
                      <span className="font-bold text-foreground">
                        {inspectLine.rate_snapshot.multiplication_factor != null
                          ? `${inspectLine.rate_snapshot.multiplication_factor}×`
                          : '1.0×'}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setInspectLine(null)}>
              {t('close', 'Close')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation — statutory payee lines are irreversible once removed */}
      <AlertDialog open={!!lineToDelete} onOpenChange={(open) => !open && setLineToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              {t('delete_title', 'Remove payee line from batch?')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('delete_desc_1', 'This permanently removes')}{' '}<span className="font-semibold text-foreground">{lineToDelete?.landowner_name || t('unnamed_payee', 'Unnamed Payee')}</span>{' '}
              {lineToDelete?.plot_reference ? `(${lineToDelete.plot_reference})` : ''} {t('delete_desc_2', 'and its award of')}{' '}<span className="font-semibold text-foreground">{formatINR(lineToDelete?.total_award ?? 0)}</span>{' '}{t('delete_desc_3', 'from the batch totals. This action cannot be undone.')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteLine.isPending}>{t('delete_keep', 'Keep Line')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteLine.isPending}
              onClick={(e) => {
                e.preventDefault() // keep the dialog open until the mutation settles
                if (lineToDelete) deleteLine.mutate(lineToDelete.id)
              }}
            >
              {deleteLine.isPending ? t('delete_removing', 'Removing...') : t('delete_remove', 'Remove Line')}
            </AlertDialogAction>
            {/* Close the confirm dialog on success — placed outside the action button
                because AlertDialogAction closes the dialog natively on click. */}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Add Payee / Share Register Picker Dialog */}
      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Plus className="h-5 w-5 text-success" />
              {t('picker_title', 'Add Payee Claim to Batch')}
            </DialogTitle>
            <DialogDescription>
              {t('picker_desc', 'Pick an eligible share from the authenticated Land Share Register (M28) or enter statutory valuation.')}
            </DialogDescription>
          </DialogHeader>

          {/* If proposal exists, show eligible shares */}
          {payroll.proposal_id && eligibleShares && eligibleShares.length > 0 ? (
            <div className="space-y-3">
              <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                {t('picker_register_label', 'Select from Eligible Share Register:')}
              </Label>
              <div className="max-h-56 overflow-y-auto space-y-2 border rounded-md p-2">
                {eligibleShares.map((s: any) => (
                  <div
                    key={s.share_reg_id}
                    onClick={() => {
                      if (s.already_in_payroll) return // double-award guard: never select an already-awarded share
                      setSelectedShare(s)
                      const displayRef = formatPlotKhRef({
                        plotNo: s.plot_no,
                        khatianNo: s.khatian_no,
                      })
                      setCustomForm({
                        ...customForm,
                        landowner_name: s.owner_name,
                        plot_reference: displayRef,
                        own_share_acres: s.share_acres != null ? String(s.share_acres) : '',
                        payee_pan_last4: s.pan_last4 ? String(s.pan_last4) : '',
                        owner_id: s.owner_id ? String(s.owner_id) : '',
                      })
                      setFieldErrors({})
                    }}
                    className={`flex items-center justify-between p-2 rounded border transition text-xs ${
                      s.already_in_payroll
                        ? 'opacity-50 cursor-not-allowed border-border/50 bg-muted/20' // disabled affordance: unselectable already-awarded share
                        : selectedShare?.share_reg_id === s.share_reg_id
                        ? 'cursor-pointer border-success bg-success-soft/60 dark:bg-success-soft/30'
                        : 'cursor-pointer border-border hover:bg-muted/30'
                    }`}
                  >
                    <div>
                      <span className="font-semibold text-foreground">{s.owner_name}</span>
                      <span className="ml-2 font-mono text-xs text-muted-foreground">
                        {formatPlotKhRef({ plotNo: s.plot_no, khatianNo: s.khatian_no })} ({s.share_acres} ac)
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="text-xs">
                        {s.payee_type || 'OWNER'}
                      </Badge>
                      {s.already_in_payroll && (
                        <Badge variant="destructive" className="text-xs">
                          {t('picker_already_added', 'Already Added')}
                        </Badge>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-medium">{t('f_landowner', 'Landowner Name')} <span className="text-destructive">*</span></Label>
              <Input
                value={customForm.landowner_name}
                onChange={(e) => setCustomForm({ ...customForm, landowner_name: e.target.value })}
                placeholder={t('f_landowner_ph', 'e.g. Ramesh Kumar Sahoo')}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-medium">{t('f_plot_ref', 'Plot Reference')} <span className="text-destructive">*</span></Label>
              <Input
                value={customForm.plot_reference}
                onChange={(e) => setCustomForm({ ...customForm, plot_reference: e.target.value })}
                placeholder={t('f_plot_kh_ph', 'e.g. Plot 142/3, Kh 12')}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-medium">
                {t('f_owner_ref', 'Owner Reference')} <span className="text-destructive">*</span>
              </Label>
              <Input
                value={customForm.owner_id}
                onChange={(e) => {
                  setCustomForm({ ...customForm, owner_id: e.target.value })
                  setFieldErrors((prev) => ({ ...prev, owner_id: '' }))
                }}
                placeholder={selectedShare?.owner_id ? String(selectedShare.owner_id) : t('f_owner_ref_ph', 'Register ID / citizen hash / owner code (max 64)')}
                disabled={!!selectedShare?.owner_id}
                maxLength={64}
                aria-invalid={!!fieldErrors.owner_id}
                className={`h-8 text-xs font-mono ${fieldErrors.owner_id ? 'border-destructive focus-visible:ring-destructive' : ''}`}
              />
              {fieldErrors.owner_id ? (
                <p className="text-xs font-medium text-destructive">{t('err_owner_ref', 'Owner reference is required (register ID or owner code)')}</p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {selectedShare?.owner_id
                    ? t('from_share_register', 'From Share Register')
                    : payroll.proposal_id
                    ? t('owner_ref_hint_prefill', 'Pre-filled from the Share Register when a share is selected')
                    : t('owner_ref_hint_standalone', "Standalone batch: enter the landowner's register ID or internal owner code")}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-medium">{t('f_pan', 'PAN Last-4 (masked identity)')}</Label>
              <Input
                inputMode="numeric"
                maxLength={PAN_LAST4_LENGTH}
                value={customForm.payee_pan_last4}
                onChange={(e) => {
                  setCustomForm({ ...customForm, payee_pan_last4: e.target.value.replace(/\D/g, '').slice(0, PAN_LAST4_LENGTH) })
                  setFieldErrors((prev) => ({ ...prev, payee_pan_last4: '' }))
                }}
                placeholder={t('f_pan_ph', 'e.g. 1234')}
                aria-invalid={!!fieldErrors.payee_pan_last4}
                className={`h-8 text-xs font-mono ${fieldErrors.payee_pan_last4 ? 'border-destructive focus-visible:ring-destructive' : ''}`}
              />
              {fieldErrors.payee_pan_last4 ? (
                <p className="text-xs font-medium text-destructive">{t('err_pan', { count: PAN_LAST4_LENGTH }, 'PAN last-4 must be exactly {count} digits')}</p>
              ) : (
                <p className="text-xs text-muted-foreground">{selectedShare?.pan_last4 ? t('from_share_register', 'From Share Register') : t('pan_hint', 'Optional — auto-filled from the Share Register when a share is selected')}</p>
              )}
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-medium">{t('f_base_land_value', 'Base Land Value (₹)')} <span className="text-destructive">*</span></Label>
              <Input
                type="number"
                value={customForm.land_value}
                onChange={(e) => {
                  setCustomForm({ ...customForm, land_value: e.target.value })
                  setFieldErrors((prev) => ({ ...prev, base_market_value: '' }))
                }}
                placeholder={t('f_base_land_ph', 'Circle rate valuation')}
                aria-invalid={!!fieldErrors.base_market_value}
                className={`h-8 text-xs font-mono ${fieldErrors.base_market_value ? 'border-destructive focus-visible:ring-destructive' : ''}`}
              />
              {fieldErrors.base_market_value && (
                <p className="text-xs font-medium text-destructive">{t('err_base_land', 'Base land value must be a non-negative number')}</p>
              )}
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-medium">{t('f_immovable_asset', 'Immovable Asset Value (₹)')}</Label>
              <Input
                type="number"
                value={customForm.asset_value}
                onChange={(e) => {
                  setCustomForm({ ...customForm, asset_value: e.target.value })
                  setFieldErrors((prev) => ({ ...prev, asset_value: '' }))
                }}
                placeholder={t('f_immovable_ph', 'Structures, trees, crops')}
                aria-invalid={!!fieldErrors.asset_value}
                className={`h-8 text-xs font-mono ${fieldErrors.asset_value ? 'border-destructive focus-visible:ring-destructive' : ''}`}
              />
              {fieldErrors.asset_value && (
                <p className="text-xs font-medium text-destructive">{t('err_asset', 'Asset value must be a non-negative number')}</p>
              )}
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-medium">{t('f_share_acres', 'Share Acres (own share)')} <span className="text-destructive">*</span></Label>
              <Input
                type="number"
                step="0.0001"
                min="0"
                value={customForm.own_share_acres}
                onChange={(e) => {
                  setCustomForm({ ...customForm, own_share_acres: e.target.value })
                  setFieldErrors((prev) => ({ ...prev, own_share_acres: '' }))
                }}
                placeholder={t('f_share_acres_ph', 'e.g. 0.35')}
                aria-invalid={!!fieldErrors.own_share_acres}
                className={`h-8 text-xs font-mono ${fieldErrors.own_share_acres ? 'border-destructive focus-visible:ring-destructive' : ''}`}
              />
              {fieldErrors.own_share_acres && (
                <p className="text-xs font-medium text-destructive">{t('err_share_acres', 'Share acres must be a positive number')}</p>
              )}
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-medium">{t('f_years_s4_s9', 'Years Since S.4 / S.9 Notification')}</Label>
              <Input
                type="number"
                step="1"
                min="0"
                max="15"
                value={customForm.years_since_notification}
                onChange={(e) => {
                  setCustomForm({ ...customForm, years_since_notification: Math.max(0, Math.floor(Number(e.target.value) || 0)) })
                  setFieldErrors((prev) => ({ ...prev, years_since_notification: '' }))
                }}
                aria-invalid={!!fieldErrors.years_since_notification}
                className={`h-8 text-xs font-mono ${fieldErrors.years_since_notification ? 'border-destructive focus-visible:ring-destructive' : ''}`}
              />
              {fieldErrors.years_since_notification ? (
                <p className="text-xs font-medium text-destructive">{t('err_years', 'Years must be a whole number (0 or more)')}</p>
              ) : (
                <p className="text-xs text-muted-foreground">{t('years_hint', 'Whole statutory years — escalation is 12% p.a. on the land base')}</p>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setPickerOpen(false)}>
              {t('cancel', 'Cancel')}
            </Button>
            <Button
              size="sm"
              className="bg-brand hover:bg-brand/90"
              disabled={
                !customForm.landowner_name ||
                !customForm.plot_reference ||
                !customForm.owner_id ||
                !customForm.land_value ||
                !customForm.own_share_acres ||
                Number(customForm.own_share_acres) <= 0 ||
                addLine.isPending
              }
              onClick={() => {
                // Two-way validation, client side: parse the EXACT payload that will
                // be submitted against the SHARED AddPayrollLineSchema — identical
                // to what AddPayrollLineUseCase enforces server-side.
                const num = (v: string) => (v === '' ? undefined : Number(v))
                const payload = {
                  payroll_id: payroll.id,
                  landowner_name: customForm.landowner_name || undefined,
                  plot_no: customForm.plot_reference,
                  share_reg_id: selectedShare?.share_reg_id ?? null,
                  owner_id: customForm.owner_id || selectedShare?.owner_id || '',
                  base_market_value: num(customForm.land_value),
                  asset_value: num(customForm.asset_value) ?? 0,
                  own_share_acres: Number(customForm.own_share_acres),
                  years_since_notification: customForm.years_since_notification,
                  payee_pan_last4: customForm.payee_pan_last4 || undefined,
                  payee_type: selectedShare?.payee_type,
                  monetary_in_lieu: selectedShare?.monetary_in_lieu ?? false,
                  escalation_from: selectedShare?.escalation_from ?? null,
                }
                const errors = validateForm(AddPayrollLineSchema, payload)
                setFieldErrors(errors ?? {})
                if (errors) {
                  toast.error(t('fix_fields', 'Please fix the highlighted fields'))
                  return
                }
                addLine.mutate(payload)
              }}
            >
              {addLine.isPending ? t('payees_adding', 'Verifying & Adding...') : t('payees_add_btn', 'Add to Payroll Batch')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Payee Bank Account & Proof Modal */}
      <PayeeBankModal line={bankModalLine} onClose={() => setBankModalLine(null)} />
    </div>
  )
}

function PayeeBankCell({ line, onOpen }: { line: PayrollLine; onOpen: () => void }) {
  const t = useAppTranslation('payroll_builder')
  const { data: bankData, isLoading } = useQuery({
    queryKey: ['bank-account', line.payee_pan_hash],
    queryFn: async () => {
      if (!line.payee_pan_hash) return null
      const res = await fetch(`/api/bank-accounts?pan_hash=${encodeURIComponent(line.payee_pan_hash)}`)
      if (!res.ok) return null
      const json = await res.json()
      return json.data?.[0] || null
    },
    enabled: !!line.payee_pan_hash,
  })

  if (!line.payee_pan_hash) {
    return (
      <Button
        size="sm"
        variant="ghost"
        className="h-6 text-[11px] px-2 text-warning hover:bg-warning-soft/20 flex items-center gap-1"
        onClick={onOpen}
      >
        <CreditCard className="h-3 w-3" />
        {t('bank.unbanked_badge', 'Unbanked / No Proof')}
      </Button>
    )
  }

  if (isLoading) {
    return <span className="text-[11px] text-muted-foreground">...</span>
  }

  if (!bankData) {
    return (
      <Button
        size="sm"
        variant="outline"
        className="h-6 text-[11px] px-2 text-warning border-warning/40 hover:bg-warning-soft/20 flex items-center gap-1"
        onClick={onOpen}
      >
        <CreditCard className="h-3 w-3" />
        {t('bank.unbanked_badge', 'Unbanked / No Proof')}
      </Button>
    )
  }

  return (
    <Button
      size="sm"
      variant="outline"
      className="h-6 text-[11px] px-2 text-success-soft-foreground border-success/40 hover:bg-success-soft/20 flex items-center gap-1"
      onClick={onOpen}
    >
      <CreditCard className="h-3 w-3" />
      <span>{bankData.account_number_mask}</span>
      {bankData.verification_file_id && <span className="text-success font-bold" title="Proof Attached">✓</span>}
    </Button>
  )
}

function PayeeBankModal({
  line,
  onClose,
}: {
  line: PayrollLine | null
  onClose: () => void
}) {
  const t = useAppTranslation('payroll_builder')
  const qc = useQueryClient()
  const [accNo, setAccNo] = React.useState('')
  const [holderName, setHolderName] = React.useState('')
  const [ifsc, setIfsc] = React.useState('')
  const [bankName, setBankName] = React.useState('')
  const [branchName, setBranchName] = React.useState('')
  const [isSaving, setIsSaving] = React.useState(false)

  const { data: bankData } = useQuery({
    queryKey: ['bank-account', line?.payee_pan_hash],
    queryFn: async () => {
      if (!line?.payee_pan_hash) return null
      const res = await fetch(`/api/bank-accounts?pan_hash=${encodeURIComponent(line.payee_pan_hash)}`)
      if (!res.ok) return null
      const json = await res.json()
      return json.data?.[0] || null
    },
    enabled: !!line?.payee_pan_hash,
  })

  React.useEffect(() => {
    if (line) {
      setHolderName(line.landowner_name || '')
      if (bankData) {
        setAccNo('')
        setHolderName(bankData.account_holder_name || line.landowner_name || '')
        setIfsc(bankData.ifsc_code || '')
        setBankName(bankData.bank_name || '')
        setBranchName(bankData.branch_name || '')
      }
    }
  }, [line, bankData])

  if (!line) return null

  const handleSave = async () => {
    if (!accNo.trim()) {
      toast.error(t('err_acc_required', 'Account number is required'))
      return
    }
    if (!ifsc.trim() || ifsc.trim().length !== 11) {
      toast.error(t('err_ifsc_invalid', 'Valid 11-digit IFSC code is required'))
      return
    }

    setIsSaving(true)
    try {
      const res = await fetch('/api/bank-accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pan_hash: line.payee_pan_hash || null,
          account_number: accNo.trim(),
          account_holder_name: holderName.trim() || line.landowner_name || 'Payee',
          ifsc_code: ifsc.trim().toUpperCase(),
          bank_name: bankName.trim() || null,
          branch_name: branchName.trim() || null,
          verification_file_id: line.id,
        }),
      })

      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error || 'Failed to save bank account')
      }

      toast.success(t('bank.saved_success', 'Bank details saved successfully'))
      qc.invalidateQueries({ queryKey: ['bank-account', line.payee_pan_hash] })
      onClose()
    } catch (e: any) {
      toast.error(e.message || 'Error saving bank account')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Dialog open={!!line} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-primary" />
            {t('bank.modal_title', 'Payee Bank Account & Proof')}
          </DialogTitle>
          <DialogDescription>
            {t('bank.modal_desc', 'Manage bank details and scanned passbook/cheque proof for statutory disbursement.')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="rounded-md border bg-muted/40 p-3 space-y-1 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t('inspect_payee', 'Landowner:')}</span>
              <span className="font-semibold">{line.landowner_name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t('inspect_plot_ref', 'Plot Ref:')}</span>
              <span className="font-mono">{line.plot_reference || '-'}</span>
            </div>
            {line.payee_pan_last4 && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">PAN:</span>
                <span className="font-mono font-semibold">••••{line.payee_pan_last4}</span>
              </div>
            )}
            {bankData && (
              <div className="flex justify-between pt-1 border-t border-muted">
                <span className="text-muted-foreground">{t('bank.linked_badge', 'Current Masked Account:')}</span>
                <span className="font-mono font-semibold text-success">{bankData.account_number_mask} ({bankData.bank_name || 'Bank'})</span>
              </div>
            )}
          </div>

          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">{t('bank.account_number', 'Account Number *')}</Label>
              <Input
                type="text"
                placeholder="e.g. 123456789012"
                value={accNo}
                onChange={(e) => setAccNo(e.target.value)}
                className="h-8 text-xs font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t('bank.account_holder', 'Account Holder Name')}</Label>
              <Input
                type="text"
                value={holderName}
                onChange={(e) => setHolderName(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">{t('bank.ifsc_code', 'IFSC Code *')}</Label>
                <Input
                  type="text"
                  placeholder="SBIN0001234"
                  value={ifsc}
                  onChange={(e) => setIfsc(e.target.value.toUpperCase())}
                  className="h-8 text-xs font-mono uppercase"
                  maxLength={11}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">{t('bank.bank_name', 'Bank Name')}</Label>
                <Input
                  type="text"
                  placeholder="State Bank of India"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t('bank.branch_name', 'Branch Name')}</Label>
              <Input
                type="text"
                placeholder="Branch / City"
                value={branchName}
                onChange={(e) => setBranchName(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1 pt-2">
              <Label className="text-xs">{t('bank.upload_proof', 'Attach Passbook / Cancelled Cheque (PDF/Image)')}</Label>
              <EntityFileManagerTrigger
                entityType="bank_account"
                entityId={line.owner_id || line.id}
                label={t('bank.upload_proof', 'Attach Passbook / Cancelled Cheque')}
                size="sm"
                className="w-full text-xs justify-start"
              />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose} disabled={isSaving}>
            {t('close', 'Close')}
          </Button>
          <Button size="sm" onClick={handleSave} disabled={isSaving} className="bg-brand text-xs">
            {isSaving ? 'Saving...' : t('bank.save_btn', 'Save Bank Details')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
