'use client'

import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import Decimal from 'decimal.js'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/shared/components/ui/card'
import { Badge } from '@/shared/components/ui/badge'
import { Separator } from '@/shared/components/ui/separator'
import { CollapsibleSectionCard } from '@/shared/components/coalrr/CollapsibleSectionCard'
import { EntityFileManagerTrigger } from '@/shared/components/coalrr/file-manager/EntityFileManagerTrigger'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { formatINR } from '@/lib/utils/formatters'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import {
  FileCheck2,
  CheckCircle2,
  AlertTriangle,
  Scale,
  Building,
  TreeDeciduous,
  FileSignature,
  ShieldCheck,
} from 'lucide-react'

// Precision must match AddPayrollLineUseCase (financial compliance) — the ₹0.00
// reconciliation verdict must NEVER depend on IEEE-754 float arithmetic.
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP })

interface PayrollLine {
  id: string
  landowner_name?: string
  land_value: string | number
  asset_value: string | number
  solatium_amount: string | number
  escalation_amount: string | number
  total_award: string | number
}

interface PayrollValuationsTabProps {
  payroll: {
    id: string
    payroll_code: string
    state: string
    total_award: string | number
    landowner_count: number
    lines?: PayrollLine[]
  }
}

/** Canonical file-workspace tags for the mandatory statutory valuation
 *  certificates. Attachments tagged with these values in the entity file
 *  workspace (compensation_payroll) drive the live status badges below. */
export const VALUATION_CERTIFICATE_TAGS = {
  circleRateGazette: 'valuation-cert:circle-rate-gazette',
  structureValuation: 'valuation-cert:structure-valuation',
  cropValuation: 'valuation-cert:crop-valuation',
  jointInspection: 'valuation-cert:joint-inspection',
} as const

interface EntityFileRow {
  attachment_id: string
  file_name: string
  tags: string[]
  entry_ts: string
}

function CertificateStatusBadge({ uploads, fallbackLabel, t }: { uploads: EntityFileRow[]; fallbackLabel: string; t: (key: string, ...args: any[]) => string }) {
  if (uploads.length === 0) {
    return <Badge variant="outline" className="text-xs text-muted-foreground">{fallbackLabel}</Badge>
  }
  const latest = uploads.reduce((a, b) => (a.entry_ts > b.entry_ts ? a : b))
  return (
    <Badge variant="outline" className="text-xs bg-success-soft text-success-soft-foreground border-success gap-1">
      <CheckCircle2 className="h-3 w-3" />
      {t('val_uploaded', { count: uploads.length, date: new Date(latest.entry_ts).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) }, '{count} uploaded · {date}')}
    </Badge>
  )
}

export function PayrollValuationsTab({ payroll }: PayrollValuationsTabProps) {
  const t = useAppTranslation('payroll_builder')
  const lines = payroll.lines || []

  // Arbitrary-precision reconciliation (₹0.00 tolerance) — float reduce() drift
  // could flip the statutory verdict on crore-scale batches (M4 review fix H7).
  const sumTotal = lines.reduce(
    (acc, l) => acc.plus(new Decimal(String(l.total_award ?? '0'))),
    new Decimal(0)
  )
  const headerTotal = new Decimal(String(payroll.total_award ?? '0'))
  const diff = sumTotal.minus(headerTotal).abs()
  const isReconciled = lines.length > 0 && diff.lessThan('0.01')

  // Live certificate evidence from the entity file workspace. Shares the
  // modal's query key so uploads via the File Manager refresh this view.
  const { data: certFiles = [] } = useQuery<EntityFileRow[]>({
    queryKey: ['entity-files', CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL, payroll.id],
    queryFn: async () => {
      const res = await fetch(`/api/files/entity/${CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL}/${payroll.id}`)
      if (!res.ok) return []
      const json = await res.json()
      return (json?.data ?? []) as EntityFileRow[]
    },
  })
  const fileList = Array.isArray(certFiles) ? certFiles : []
  const uploadsFor = (tag: string) =>
    fileList.filter((f) => f.tags?.some((t) => t.toLowerCase() === tag.toLowerCase()))

  return (
    <div className="space-y-6">
      {/* Reconciliation Banner */}
      <Card className={`border ${isReconciled ? 'border-success bg-success-soft/50 dark:bg-success-soft/20 dark:border-success' : 'border-warning bg-warning-soft/50 dark:bg-warning-soft/20 dark:border-warning'}`}>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {isReconciled ? (
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-success-soft dark:bg-success-soft/30 text-success dark:text-success-soft-foreground">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
              ) : (
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-warning-soft dark:bg-warning-soft text-warning dark:text-brand-soft-foreground">
                  <AlertTriangle className="h-5 w-5" />
                </div>
              )}
              <div>
                <CardTitle className="text-base font-bold">
                  {isReconciled
                    ? t('val_reconciled_title', '₹0.00-Tolerance Valuation Reconciled')
                    : t('val_pending_title', 'Valuation Reconciliation Pending or Incomplete')}
                </CardTitle>
                <CardDescription className="text-xs">
                  {isReconciled
                    ? t('val_reconciled_desc', 'Sum of all individual payee awards strictly matches batch award header amount.')
                    : t('val_pending_desc', 'Header and line items difference must be zero before GM / Director vetting.')}
                </CardDescription>
              </div>
            </div>

            <div className="text-right">
              <span className="text-xs text-muted-foreground block font-mono">{t('val_delta', 'Reconciliation Delta:')}</span>
              <span className={`font-mono text-base font-bold ${isReconciled ? 'text-success-soft-foreground dark:text-success-soft-foreground' : 'text-warning-soft-foreground dark:text-warning-soft-foreground'}`}>
                ₹{diff.toFixed(2)}
              </span>
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-0 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 bg-background/80 rounded-lg p-3 border">
            <div>
              <span className="text-muted-foreground">{t('val_header_total', 'Batch Header Total:')}</span>
              <p className="font-mono font-bold text-sm">{formatINR(headerTotal.toString())}</p>
            </div>
            <div>
              <span className="text-muted-foreground">{t('val_sum_lines', 'Sum of Payee Lines:')}</span>
              <p className="font-mono font-bold text-sm">{formatINR(sumTotal.toString())}</p>
            </div>
            <div>
              <span className="text-muted-foreground">{t('val_line_count', 'Line Items Count:')}</span>
              <p className="font-mono font-bold text-sm">{lines.length} / {payroll.landowner_count}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Required Statutory Valuation Certificates */}
      <CollapsibleSectionCard
        title={t('val_certs_title', 'Departmental Valuation Certificates')}
        subtitle={t('val_certs_subtitle', 'Mandatory baseline certificates required to validate rates and asset compensation')}
        icon={FileCheck2}
        defaultOpen={true}
        badge={
          <EntityFileManagerTrigger
            entityType={CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL}
            entityId={payroll.id}
            label={t('val_upload_btn', 'Upload / View Certificates')}
            size="sm"
          />
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border bg-card p-3 flex items-start gap-3">
            <div className="p-2 rounded-md bg-info-soft text-info-soft-foreground dark:bg-info-soft dark:text-info-soft-foreground">
              <Scale className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-xs font-semibold">{t('val_cert_gazette', 'Competent Authority Circle Rate Gazette')}</span>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t('val_cert_gazette_desc', 'Official Circle / Stamp Valuation notification issued by the District Collector.')}
              </p>
              <div className="mt-2 flex items-center justify-between">
                <CertificateStatusBadge
                  uploads={uploadsFor(VALUATION_CERTIFICATE_TAGS.circleRateGazette)}
                  fallbackLabel={t('val_not_uploaded_gazette', 'Not uploaded — tag as circle-rate-gazette')}
                  t={t}
                />
              </div>
            </div>
          </div>

          <div className="rounded-lg border bg-card p-3 flex items-start gap-3">
            <div className="p-2 rounded-md bg-warning-soft text-warning-soft-foreground dark:bg-warning-soft dark:text-brand-soft-foreground">
              <Building className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-xs font-semibold">{t('val_cert_structure', 'PWD / State Structure Valuation Report')}</span>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t('val_cert_structure_desc', 'Itemized assessment of houses, wells, tube-wells, borewells, and masonry.')}
              </p>
              <div className="mt-2 flex items-center justify-between">
                <CertificateStatusBadge
                  uploads={uploadsFor(VALUATION_CERTIFICATE_TAGS.structureValuation)}
                  fallbackLabel={t('val_not_uploaded_structure', 'Not uploaded — tag as structure-valuation')}
                  t={t}
                />
              </div>
            </div>
          </div>

          <div className="rounded-lg border bg-card p-3 flex items-start gap-3">
            <div className="p-2 rounded-md bg-success-soft text-success-soft-foreground dark:bg-success-soft dark:text-success-soft-foreground">
              <TreeDeciduous className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-xs font-semibold">{t('val_cert_crop', 'Forest & Horticulture Crop Valuation')}</span>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t('val_cert_crop_desc', 'Valuation certificate for timber, fruit-bearing trees, and standing crops.')}
              </p>
              <div className="mt-2 flex items-center justify-between">
                <CertificateStatusBadge
                  uploads={uploadsFor(VALUATION_CERTIFICATE_TAGS.cropValuation)}
                  fallbackLabel={t('val_not_uploaded_crop', 'Not uploaded — tag as crop-valuation')}
                  t={t}
                />
              </div>
            </div>
          </div>

          <div className="rounded-lg border bg-card p-3 flex items-start gap-3">
            <div className="p-2 rounded-md bg-info-soft text-info-soft-foreground dark:bg-info-soft dark:text-info-soft-foreground">
              <FileSignature className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-xs font-semibold">{t('val_cert_joint', 'Surveyor & Land Officer Joint Statement')}</span>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t('val_cert_joint_desc', 'Joint ground inspection statement confirming boundaries, possession, and tree count.')}
              </p>
              <div className="mt-2 flex items-center justify-between">
                <CertificateStatusBadge
                  uploads={uploadsFor(VALUATION_CERTIFICATE_TAGS.jointInspection)}
                  fallbackLabel={t('val_not_uploaded_joint', 'Not uploaded — tag as joint-inspection')}
                  t={t}
                />
              </div>
            </div>
          </div>
        </div>
      </CollapsibleSectionCard>
    </div>
  )
}
