'use client';

import * as React from 'react';
import { SectionCard } from '@/shared/components/coalrr';
import { StateBadge } from '@/shared/components/coalrr';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Award, FileCheck, CheckCircle2, AlertCircle } from 'lucide-react';
import { rnrConfig } from '@/core/config/rnr.config';
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages';
import type { RnrPayroll } from '@/shared/components/coalrr/views/RnrAssetView';

export interface PublicationConvergenceTabProps {
  payroll: RnrPayroll;
  onOpenPublishModal: () => void;
}

export function PublicationConvergenceTab({ payroll, onOpenPublishModal }: PublicationConvergenceTabProps) {
  const isAwardApproved = payroll.state === rnrConfig.payrollStates.RNR_AWARD_APPROVED;
  const canPublish = payroll.state === rnrConfig.publishPreconditionState;

  let metaObj: any = {};
  try {
    metaObj = payroll.meta ? JSON.parse(payroll.meta) : {};
  } catch {
    metaObj = {};
  }

  const publicationRecord = metaObj.award_publication;

  return (
    <div className="space-y-6">
      {/* Statutory Award Banner */}
      <SectionCard
        title="Statutory R&R Award Sanction"
        icon={Award}
        description="Official award reference allocated upon CMD statutory sanction"
        action={
          canPublish && (
            <Button size="sm" className="bg-brand hover:bg-brand/90 text-white" onClick={onOpenPublishModal}>
              <Award className="mr-1.5 h-4 w-4" />
              Publish Award
            </Button>
          )
        }
      >
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-xl border border-warning bg-warning-soft/50 p-4 dark:border-warning dark:bg-warning-soft/30">
          <div>
            <span className="text-xs font-medium text-warning-soft-foreground dark:text-warning-soft-foreground uppercase tracking-wide">
              Official R&R Award Reference Number
            </span>
            <p className="mt-1 font-mono text-xl font-bold text-foreground">
              {payroll.rr_award_no || 'Pending Final Sanction'}
            </p>
          </div>
          <StateBadge state={payroll.state} size="md" />
        </div>

        {/* Publication details if published */}
        {publicationRecord && (
          <div className="mt-4 space-y-2 rounded-lg border border-border/60 bg-card p-4 text-xs">
            <h4 className="font-semibold text-foreground flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-success" />
              Official Publication Record
            </h4>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <span className="text-muted-foreground">Published By:</span>
                <p className="font-medium">{publicationRecord.published_by}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Published At:</span>
                <p className="font-mono">{new Date(publicationRecord.published_at).toLocaleString()}</p>
              </div>
              {publicationRecord.website_url && (
                <div className="col-span-2">
                  <span className="text-muted-foreground">Website Notice:</span>
                  <a
                    href={publicationRecord.website_url}
                    target="_blank"
                    rel="noreferrer"
                    className="block font-mono text-warning hover:underline truncate"
                  >
                    {publicationRecord.website_url}
                  </a>
                </div>
              )}
              {publicationRecord.newspaper_references?.length > 0 && (
                <div className="col-span-2">
                  <span className="text-muted-foreground">Newspaper Publications:</span>
                  <p className="font-medium">{publicationRecord.newspaper_references.join(', ')}</p>
                </div>
              )}
            </div>
          </div>
        )}
      </SectionCard>

      {/* M8 Convergence Order Readiness Panel */}
      <SectionCard
        title="M8 Convergence Order Readiness"
        icon={FileCheck}
        description="Gate unlock criteria for M8 final possession and joint land-asset convergence order"
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-lg border border-border/60 p-3">
            <div className="flex items-center gap-2.5">
              {isAwardApproved ? (
                <CheckCircle2 className="h-5 w-5 text-success" />
              ) : (
                <AlertCircle className="h-5 w-5 text-warning" />
              )}
              <div>
                <p className="text-xs font-semibold">R&R Asset Award Sanctioned</p>
                <p className="text-xs text-muted-foreground">
                  Requires CMD approval (RnRAwardApproved or Published state)
                </p>
              </div>
            </div>
            <Badge variant={isAwardApproved ? 'default' : 'secondary'} className={isAwardApproved ? 'bg-brand' : ''}>
              {isAwardApproved ? 'Satisfied' : 'Pending'}
            </Badge>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border/60 p-3">
            <div className="flex items-center gap-2.5">
              {payroll.rr_award_no ? (
                <CheckCircle2 className="h-5 w-5 text-success" />
              ) : (
                <AlertCircle className="h-5 w-5 text-warning" />
              )}
              <div>
                <p className="text-xs font-semibold">Statutory Award Number Allocated</p>
                <p className="text-xs text-muted-foreground">
                  Official award identifier assigned to batch
                </p>
              </div>
            </div>
            <Badge variant={payroll.rr_award_no ? 'default' : 'secondary'} className={payroll.rr_award_no ? 'bg-brand' : ''}>
              {payroll.rr_award_no ? 'Satisfied' : 'Pending'}
            </Badge>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border/60 p-3">
            <div className="flex items-center gap-2.5">
              {(payroll.lines?.length ?? 0) > 0 ? (
                <CheckCircle2 className="h-5 w-5 text-success" />
              ) : (
                <AlertCircle className="h-5 w-5 text-warning" />
              )}
              <div>
                <p className="text-xs font-semibold">Payee Schedule Reconciled</p>
                <p className="text-xs text-muted-foreground">
                  Batch contains verified entitlement and valuation lines
                </p>
              </div>
            </div>
            <Badge variant={(payroll.lines?.length ?? 0) > 0 ? 'default' : 'secondary'} className={(payroll.lines?.length ?? 0) > 0 ? 'bg-brand' : ''}>
              {(payroll.lines?.length ?? 0) > 0 ? 'Satisfied' : 'Pending'}
            </Badge>
          </div>

          {/* Convergence Readiness Status */}
          <div className={`mt-4 rounded-xl border p-4 text-center ${
            isAwardApproved
              ? 'border-success bg-success-soft text-success-soft-foreground dark:border-success dark:bg-success-soft/40 dark:text-success-soft-foreground'
              : 'border-warning bg-warning-soft text-warning-soft-foreground dark:border-warning dark:bg-warning-soft/40 dark:text-warning-soft-foreground'
          }`}>
            <p className="text-sm font-bold">
              {isAwardApproved
                ? 'Ready for M8 Convergence Order Integration'
                : 'Pending Statutory Sanctions for M8 Gate Unlock'}
            </p>
            <p className="mt-1 text-xs opacity-80">
              {isAwardApproved
                ? 'R&R asset payroll satisfies all prerequisite gates to converge with M4 Land Compensation for final possession hand-over.'
                : 'Complete the 7-stage approval spine to unlock the joint convergence order.'}
            </p>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
