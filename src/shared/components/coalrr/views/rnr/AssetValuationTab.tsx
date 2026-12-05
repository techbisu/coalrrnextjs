'use client';

import * as React from 'react';
import { useMutation } from '@tanstack/react-query';
import type { Column } from '@/shared/components/coalrr';
import {
  SectionCard,
  DataTable,
} from '@/shared/components/coalrr';
import { Badge } from '@/shared/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/shared/components/ui/dialog';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/shared/components/ui/select';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Separator } from '@/shared/components/ui/separator';
import { Button } from '@/shared/components/ui/button';
import { Eye, Trash2, Plus, Loader2 } from 'lucide-react';
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages';
import { formatINR } from '@/lib/utils/formatters';
import { toast } from 'sonner';
import type { DynamicRateItem, RnrPayroll, RnrLine } from '@/shared/components/coalrr/views/RnrAssetView';
import type { PafRecord } from '@/shared/components/coalrr/views/RnrAssetView';

export interface AssetValuationTabProps {
  payroll: RnrPayroll;
  dynamicRates: DynamicRateItem[];
  pafRecords: PafRecord[];
  onViewSnapshot: (snapshot: any) => void;
  onInvalidate: () => void;
}

export function AssetValuationTab({ payroll, dynamicRates, pafRecords, onViewSnapshot, onInvalidate }: AssetValuationTabProps) {
  const [addDialogOpen, setAddDialogOpen] = React.useState(false);
  const isDrafting = payroll.state === WORKFLOW_STAGE.DRAFTING;

  // Dynamic Add Line Form
  const [form, setForm] = React.useState({
    line_kind: 'ASSET',
    paf_id: '',
    paf_asset_id: '',
    payee_name: '',
    payee_pan_last4: '',
    entitlement_type: '',
    sor_rate_code: '',
    quantity: '1',
    unit: 'unit',
    rate_per_unit: '',
    expert_amount: '',
    pwd_rate_reference: '',
    cert_file_id: '',
  });

  const addLineMutation = useMutation({
    mutationFn: async (payload: any) => {
      const r = await fetch(`/api/rnr-payrolls/${payroll.id}/lines`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(d.error ?? 'Failed to add valuation line');
      }
      return r.json();
    },
    onSuccess: (line: any) => {
      toast.success(`Valuation line added for ${line.payee_name || line.beneficiary_name}`);
      setAddDialogOpen(false);
      setForm({
        line_kind: 'ASSET',
        paf_id: '',
        paf_asset_id: '',
        payee_name: '',
        payee_pan_last4: '',
        entitlement_type: '',
        sor_rate_code: '',
        quantity: '1',
        unit: 'unit',
        rate_per_unit: '',
        expert_amount: '',
        pwd_rate_reference: '',
        cert_file_id: '',
      });
      onInvalidate();
    },
    onError: (e: Error) => toast.error('Failed to add line', { description: e.message }),
  });

  const deleteLineMutation = useMutation({
    mutationFn: async (lineId: string) => {
      const r = await fetch(`/api/rnr-payrolls/${payroll.id}/lines/${lineId}`, { method: 'DELETE' });
      if (!r.ok) throw new Error('Failed to delete line');
      return r.json();
    },
    onSuccess: () => {
      toast.success('Line removed');
      onInvalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleRateCodeChange = (rateCode: string) => {
    const found = dynamicRates.find((r) => r.code === rateCode);
    if (found) {
      setForm((f) => ({
        ...f,
        sor_rate_code: rateCode,
        entitlement_type: found.label,
        rate_per_unit: String(found.rate_per_unit),
        unit: found.unit,
      }));
    }
  };

  const handlePafSelect = (pafId: string) => {
    const paf = pafRecords.find((r) => r.id === pafId);
    if (paf) {
      setForm((f) => ({
        ...f,
        paf_id: pafId,
        payee_name: paf.beneficiary_name,
        payee_pan_last4: paf.pan_last4 || f.payee_pan_last4,
      }));
    }
  };

  const columns: Column<RnrLine>[] = [
    {
      key: 'line_kind',
      header: 'Kind',
      render: (r) => (
        <Badge variant="outline" className="text-xs uppercase">
          {r.line_kind || 'ASSET'}
        </Badge>
      ),
    },
    {
      key: 'paf_asset_id',
      header: 'Asset Ref / Entitlement',
      render: (r) => (
        <div>
          <p className="font-semibold text-xs text-foreground">{r.entitlement_type || r.sor_rate_code || 'Asset Line'}</p>
          <p className="font-mono text-xs text-muted-foreground">{r.paf_asset_id || r.paf_id || '—'}</p>
        </div>
      ),
    },
    {
      key: 'quantity',
      header: 'Qty & Unit',
      align: 'center',
      render: (r) => (
        <span className="font-mono text-xs">
          {r.quantity || 1} {r.unit || 'unit'}
        </span>
      ),
    },
    {
      key: 'rate_per_unit',
      header: 'Rate / Unit',
      align: 'right',
      render: (r) => (
        <span className="tabular-nums text-xs font-medium">
          {r.rate_per_unit ? formatINR(Number(r.rate_per_unit)) : '—'}
        </span>
      ),
    },
    {
      key: 'valuation_amount',
      header: 'Valuation Amount',
      align: 'right',
      sortable: true,
      render: (r) => (
        <span className="font-bold tabular-nums text-warning-soft-foreground dark:text-warning-soft-foreground">
          {formatINR(Number(r.amount || r.valuation_amount || 0))}
        </span>
      ),
    },
    {
      key: 'rate_snapshot',
      header: 'Snapshot',
      align: 'center',
      render: (r) => {
        const snap = r.rate_snapshot || (r.formula_snapshot ? (() => { try { return JSON.parse(r.formula_snapshot) } catch { return null } })() : null);
        return snap ? (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-xs text-warning hover:text-brand-foreground-strong gap-1"
            onClick={() => onViewSnapshot(snap)}
          >
            <Eye className="h-3.5 w-3.5" />
            View
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        );
      },
    },
    {
      key: '_actions',
      header: '',
      align: 'right',
      render: (r) =>
        isDrafting ? (
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7 text-muted-foreground hover:text-destructive"
            onClick={() => deleteLineMutation.mutate(r.id)}
            disabled={deleteLineMutation.isPending}
          >
            <Trash2 className="h-4 w-4 text-destructive" />
          </Button>
        ) : null,
    },
  ];

  return (
    <>
      <SectionCard
        title="Asset Valuation & Statutory Evidence"
        icon={null as any}
        description="Line-by-line statutory math precision, rate books, and immutable audit snapshots"
        action={
          isDrafting && (
            <Button size="sm" className="bg-brand hover:bg-brand/90 text-white" onClick={() => setAddDialogOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" />
              Add Valuation Line
            </Button>
          )
        }
      >
        <DataTable
          columns={columns}
          data={payroll.lines || []}
          getRowId={(r) => r.id}
          pageSize={10}
          emptyMessage="No valuation lines added yet."
        />
      </SectionCard>

      {/* Add Line Modal */}
      <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Add R&R Asset Valuation Line</DialogTitle>
            <DialogDescription>
              Assign asset or statutory entitlement lines with immutable rate snapshot capture.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Line Kind</Label>
                <Select value={form.line_kind} onValueChange={(v) => setForm((f) => ({ ...f, line_kind: v }))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ASSET">ASSET (Structures / Trees / Wells)</SelectItem>
                    <SelectItem value="SHIFTING">SHIFTING (Relocation Grant)</SelectItem>
                    <SelectItem value="ANNUITY_CONVERSION">ANNUITY_CONVERSION (Lump Sum)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">PAF Reference (optional)</Label>
                <Select value={form.paf_id} onValueChange={handlePafSelect}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select PAF..." />
                  </SelectTrigger>
                  <SelectContent>
                    {pafRecords.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.pafNumber} — {p.beneficiary_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Payee Name</Label>
                <Input
                  value={form.payee_name}
                  onChange={(e) => setForm((f) => ({ ...f, payee_name: e.target.value }))}
                  placeholder="e.g. Ramesh Kumar"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">PAN Last 4 Digits</Label>
                <Input
                  maxLength={4}
                  value={form.payee_pan_last4}
                  onChange={(e) => setForm((f) => ({ ...f, payee_pan_last4: e.target.value }))}
                  placeholder="e.g. 1234"
                />
              </div>
            </div>

            {form.line_kind === 'ASSET' && (
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">PAF Asset ID</Label>
                <Input
                  value={form.paf_asset_id}
                  onChange={(e) => setForm((f) => ({ ...f, paf_asset_id: e.target.value }))}
                  placeholder="e.g. ASSET-001"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">Dynamic Rate Lookup (SOR Book)</Label>
              <Select value={form.sor_rate_code} onValueChange={handleRateCodeChange}>
                <SelectTrigger>
                  <SelectValue placeholder="Select from active SOR rate catalog…" />
                </SelectTrigger>
                <SelectContent>
                  {dynamicRates.map((r) => (
                    <SelectItem key={r.code} value={r.code}>
                      {r.label} — {formatINR(r.rate_per_unit)} / {r.unit}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Quantity</Label>
                <Input
                  type="number"
                  value={form.quantity}
                  onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))}
                  placeholder="1"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Unit</Label>
                <Input
                  value={form.unit}
                  onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}
                  placeholder="unit / sqm"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Rate / Unit (₹)</Label>
                <Input
                  type="number"
                  value={form.rate_per_unit}
                  onChange={(e) => setForm((f) => ({ ...f, rate_per_unit: e.target.value }))}
                  placeholder="e.g. 2500.50"
                />
              </div>
            </div>

            <Separator />

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">
                Or: Expert Certificate Amount (Overrides Rate Book)
              </Label>
              <div className="grid grid-cols-2 gap-3">
                <Input
                  type="number"
                  value={form.expert_amount}
                  onChange={(e) => setForm((f) => ({ ...f, expert_amount: e.target.value }))}
                  placeholder="Certified ₹ amount"
                />
                <Input
                  value={form.cert_file_id}
                  onChange={(e) => setForm((f) => ({ ...f, cert_file_id: e.target.value }))}
                  placeholder="Valuation Cert File ID"
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              className="bg-brand text-white hover:bg-brand/90"
              disabled={!form.payee_name || addLineMutation.isPending}
              onClick={() => {
                const payload: any = {
                  payroll_id: payroll.id,
                  line_kind: form.line_kind,
                  paf_id: form.paf_id || undefined,
                  paf_asset_id: form.paf_asset_id || undefined,
                  payee_name: form.payee_name,
                  payee_pan_last4: form.payee_pan_last4 || undefined,
                  quantity: form.quantity ? Number(form.quantity) : 1,
                  unit: form.unit || 'unit',
                  sor_rate_code: form.sor_rate_code || undefined,
                  rate_per_unit: form.rate_per_unit ? Number(form.rate_per_unit) : undefined,
                  expert_amount: form.expert_amount ? Number(form.expert_amount) : undefined,
                  valuation_cert_file_ids: form.cert_file_id ? [form.cert_file_id] : [],
                };
                addLineMutation.mutate(payload);
              }}
            >
              {addLineMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
              Save Line Item
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
