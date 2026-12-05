'use client';

import * as React from 'react';
import type { Column } from '@/shared/components/coalrr';
import { SectionCard, DataTable } from '@/shared/components/coalrr';
import { Badge } from '@/shared/components/ui/badge';
import { FileText } from 'lucide-react';
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages';
import { formatINR, maskPan } from '@/lib/utils/formatters';
import type { RnrPayroll, RnrLine } from '@/shared/components/coalrr/views/RnrAssetView';

export interface PayeeScheduleTabProps {
  payroll: RnrPayroll;
  onInvalidate: () => void;
}

export function PayeeScheduleTab({ payroll, onInvalidate }: PayeeScheduleTabProps) {
  const isDrafting = payroll.state === WORKFLOW_STAGE.DRAFTING;

  const columns: Column<RnrLine>[] = [
    {
      key: 'payee_name',
      header: 'Payee / Beneficiary',
      sortable: true,
      render: (r) => (
        <div>
          <p className="font-semibold text-foreground">{r.payee_name || r.beneficiary_name}</p>
          <p className="font-mono text-xs text-muted-foreground">PAF: {r.paf_id || 'N/A'}</p>
        </div>
      ),
    },
    {
      key: 'line_kind',
      header: 'Line Kind',
      sortable: true,
      render: (r) => {
        const kind = r.line_kind || 'ASSET';
        const color =
          kind === 'VULNERABLE'
            ? 'bg-info-soft text-info-soft-foreground border-info dark:bg-info-soft dark:text-info-soft-foreground'
            : kind === 'SHIFTING'
            ? 'bg-info-soft text-info border-info dark:bg-info-soft dark:text-info-soft-foreground'
            : kind === 'ANNUITY_CONVERSION'
            ? 'bg-info-soft text-info-soft-foreground border-info dark:bg-info-soft dark:text-info-soft-foreground'
            : 'bg-warning-soft text-warning-soft-foreground border-warning dark:bg-warning-soft dark:text-brand-soft-foreground';
        return (
          <Badge variant="outline" className={`text-xs font-medium ${color}`}>
            {kind}
          </Badge>
        );
      },
    },
    {
      key: 'payee_pan',
      header: 'PAN (Masked)',
      render: (r) => (
        <span className="font-mono text-xs font-medium tracking-wider text-foreground dark:text-muted-foreground">
          {maskPan(r.payee_pan_last4, r.payee_pan)}
        </span>
      ),
    },
    {
      key: 'entitlement_type',
      header: 'Entitlement Ref',
      render: (r) => (
        <span className="text-xs text-muted-foreground">{r.entitlement_type || r.sor_rate_code || '—'}</span>
      ),
    },
    {
      key: 'valuation_amount',
      header: 'Entitlement Award',
      align: 'right',
      sortable: true,
      render: (r) => (
        <span className="font-bold tabular-nums text-foreground">
          {formatINR(Number(r.amount || r.valuation_amount || 0))}
        </span>
      ),
    },
  ];

  const total = payroll.lines?.reduce((s, l) => s + Number(l.amount || l.valuation_amount || 0), 0) ?? 0;

  return (
    <SectionCard
      title="Statutory Payee Schedule"
      icon={FileText}
      description={`${payroll.lines?.length ?? 0} scheduled payees · PII-protected with PAN masking`}
    >
      <DataTable
        columns={columns}
        data={payroll.lines || []}
        getRowId={(r) => r.id}
        pageSize={10}
        emptyMessage="No payees scheduled yet."
      />
      {payroll.lines?.length > 0 && (
        <div className="mt-4 flex items-center justify-between rounded-lg border border-border/60 bg-muted/20 px-4 py-3">
          <span className="text-xs font-medium uppercase text-muted-foreground">Aggregate Schedule Total</span>
          <span className="text-lg font-bold text-warning-soft-foreground dark:text-warning-soft-foreground tabular-nums">
            {formatINR(total)}
          </span>
        </div>
      )}
    </SectionCard>
  );
}
