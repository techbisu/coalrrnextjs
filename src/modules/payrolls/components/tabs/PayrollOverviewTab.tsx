'use client'

import * as React from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/shared/components/ui/card'
import { Badge } from '@/shared/components/ui/badge'
import { Separator } from '@/shared/components/ui/separator'
import { CollapsibleSectionCard } from '@/shared/components/coalrr/CollapsibleSectionCard'
import { MathPreviewPanel } from '@/shared/components/coalrr/MathPreviewPanel'
import type { MathPreviewResultLike } from '@/shared/components/coalrr'
import { formatINR, formatNumber } from '@/lib/utils/formatters'
import Decimal from 'decimal.js'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import {
  Calculator,
  Landmark,
  Users,
  Award,
  Calendar,
  Layers,
  Scale,
  CheckCircle2,
  AlertCircle,
  FileCheck,
} from 'lucide-react'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

interface PayrollLine {
  id: string
  landowner_name?: string
  land_value: string | number
  asset_value: string | number
  solatium_amount: string | number
  escalation_amount: string | number
  total_award: string | number
  years_since_notification?: number
}

interface PayrollOverviewProps {
  payroll: {
    id: string
    payroll_code: string
    projectName?: string
    award_no?: string | null
    state: string
    acq_mode_id?: number | null
    multiplication_factor: string | number
    is_s14_agreed?: boolean
    landowner_count: number
    total_award: string | number
    lines?: PayrollLine[]
    meta?: string | null
    entry_ts?: string
  }
}

export function PayrollOverviewTab({ payroll }: PayrollOverviewProps) {
  const t = useAppTranslation('payroll_builder')
  const acqModeId = Number(payroll.acq_mode_id || ACQ_MODE_ID.RFCTLARR)
  const isRfctlarr = acqModeId === ACQ_MODE_ID.RFCTLARR
  const isCba = acqModeId === ACQ_MODE_ID.CBA
  const isDirectPurchase = acqModeId === ACQ_MODE_ID.DIRECT_PURCHASE

  const modeLabel = isRfctlarr
    ? t('ov_mode_rfctlarr', 'RFCTLARR 2013 (First Sched)')
    : isCba
    ? t('mode_cba_short', 'CBA Act 1957')
    : isDirectPurchase
    ? t('mode_direct_short', 'Direct Purchase')
    : t('ov_mode_statutory', 'Statutory Acquisition')

  const lines = payroll.lines || []
  const totalLand = lines.reduce((acc, l) => acc.plus(new Decimal(String(l.land_value || 0))), new Decimal(0)).toNumber()
  const totalAssets = lines.reduce((acc, l) => acc.plus(new Decimal(String(l.asset_value || 0))), new Decimal(0)).toNumber()
  const totalSolatium = lines.reduce((acc, l) => acc.plus(new Decimal(String(l.solatium_amount || 0))), new Decimal(0)).toNumber()
  const totalEscalation = lines.reduce((acc, l) => acc.plus(new Decimal(String(l.escalation_amount || 0))), new Decimal(0)).toNumber()

  // Live simulation state
  const [simLand, setSimLand] = React.useState('1000000')
  const [simAsset, setSimAsset] = React.useState('150000')
  const [simYears, setSimYears] = React.useState(2)
  const [simPreview, setSimPreview] = React.useState<MathPreviewResultLike | null>(null)
  const [simLoading, setSimLoading] = React.useState(false)

  React.useEffect(() => {
    if (!simLand && !simAsset) {
      setSimPreview(null)
      return
    }
    setSimLoading(true)
    const t = setTimeout(async () => {
      try {
        const res = await fetch('/api/math/preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            land_value: simLand || '0',
            asset_value: simAsset || '0',
            years_since_notification: simYears,
            multiplication_factor: payroll.multiplication_factor,
            acq_mode_id: acqModeId,
            is_s14_agreed: payroll.is_s14_agreed,
          }),
        })
        if (res.ok) {
          const data = await res.json()
          setSimPreview(data)
        }
      } catch {
        // quiet fallback
      } finally {
        setSimLoading(false)
      }
    }, 300)
    return () => clearTimeout(t)
  }, [simLand, simAsset, simYears, payroll.multiplication_factor, acqModeId, payroll.is_s14_agreed])

  return (
    <div className="space-y-6">
      {/* 4 Stat Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-border/60 bg-card/60 backdrop-blur-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('ov_total_award', 'Total Award')}
            </CardTitle>
            <Landmark className="h-4 w-4 text-success" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-success-soft-foreground dark:text-success-soft-foreground">
              {formatINR(payroll.total_award)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{t('ov_total_award_desc', 'Sum of all approved payee claims')}</p>
          </CardContent>
        </Card>

        <Card className="border-border/60 bg-card/60 backdrop-blur-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('ov_landowners', 'Landowners / Payees')}
            </CardTitle>
            <Users className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-foreground">
              {payroll.landowner_count}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{t('ov_landowners_desc', 'Registered eligible share claims')}</p>
          </CardContent>
        </Card>

        <Card className="border-border/60 bg-card/60 backdrop-blur-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('ov_acq_mode', 'Acquisition Mode')}
            </CardTitle>
            <Scale className="h-4 w-4 text-warning" />
          </CardHeader>
          <CardContent>
            <div className="text-base font-bold text-foreground truncate">{modeLabel}</div>
            <p className="mt-1 text-xs font-mono text-muted-foreground">
              {t('ov_mf_value', { factor: formatNumber(payroll.multiplication_factor, 2) }, 'MF: ×{factor}')}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/60 bg-card/60 backdrop-blur-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('ov_award_status', 'Award Status')}
            </CardTitle>
            <Award className="h-4 w-4 text-info-soft-foreground" />
          </CardHeader>
          <CardContent>
            {payroll.award_no ? (
              <div>
                <Badge variant="outline" className="border-info bg-info-soft text-info-soft-foreground dark:bg-info-soft dark:text-info-soft-foreground font-mono text-xs">
                  {payroll.award_no}
                </Badge>
                <p className="mt-1 text-xs text-success flex items-center gap-1 font-medium">
                  <CheckCircle2 className="h-3 w-3" /> {t('ov_published', 'Published & Active')}
                </p>
              </div>
            ) : (
              <div>
                <span className="text-sm font-semibold text-muted-foreground">{t('ov_unallocated', 'Unallocated')}</span>
                <p className="mt-1 text-xs text-muted-foreground">{t('ov_unallocated_desc', 'Issued at CMD Sanction')}</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Mode & Statutory Rate Snapshot */}
      <CollapsibleSectionCard
        title={t('ov_engine_title', 'Statutory Rate Engine & Mode Parameters')}
        subtitle={t('ov_engine_subtitle', 'Mandatory rule-based parameters applied across all payee lines')}
        icon={Calculator}
        defaultOpen={true}
        badge={
          <Badge variant="secondary" className="text-xs font-mono">
            {isRfctlarr ? t('ov_solatium_100', '100% Solatium') : isCba ? t('ov_solatium_30', '30% Solatium') : t('ov_solatium_0', '0% Solatium')}
          </Badge>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border bg-muted/20 p-3 space-y-1">
            <span className="text-xs text-muted-foreground font-medium">{t('field_factor', 'Multiplication Factor')}</span>
            <p className="text-base font-bold font-mono">×{formatNumber(payroll.multiplication_factor, 4)}</p>
            <p className="text-xs text-muted-foreground">{t('ov_mf_desc', 'Applies to Base Circle Rate')}</p>
          </div>

          <div className="rounded-lg border bg-muted/20 p-3 space-y-1">
            <span className="text-xs text-muted-foreground font-medium">{t('ov_solatium_rate', 'Solatium Rate')}</span>
            <p className="text-base font-bold font-mono text-info-soft-foreground">
              {isRfctlarr ? t('ov_solatium_sec100', '100% (Sec 30(1))') : isCba ? t('ov_solatium_sec30', '30% (Sec 13(2))') : t('ov_solatium_sec0', '0% (Direct)')}
            </p>
            <p className="text-xs text-muted-foreground">
              {isRfctlarr ? t('ov_solatium_on100', '100% on (Land + Assets)') : isCba ? t('ov_solatium_on30', '30% on (Land + Assets)') : t('ov_solatium_on0', 'Consensual transfer')}
            </p>
          </div>

          <div className="rounded-lg border bg-muted/20 p-3 space-y-1">
            <span className="text-xs text-muted-foreground font-medium">{t('ov_escalation', 'Statutory Escalation')}</span>
            <p className="text-base font-bold font-mono text-warning">
              {isDirectPurchase ? t('ov_esc_0', '0%') : t('ov_esc_12', '12.00% p.a.')}
            </p>
            <p className="text-xs text-muted-foreground">
              {isCba ? t('ov_esc_desc_cba', 'Calculated from S.9 date') : t('ov_esc_desc', 'Sec 30(3) simple interest')}
            </p>
          </div>

          <div className="rounded-lg border bg-muted/20 p-3 space-y-1">
            <span className="text-xs text-muted-foreground font-medium">{t('ov_s14', 'Section 14(1) Consent')}</span>
            <p className="text-base font-bold">
              {payroll.is_s14_agreed ? t('ov_s14_agreed', 'Agreed Price') : t('ov_s14_standard', 'Standard Formula')}
            </p>
            <p className="text-xs text-muted-foreground">
              {payroll.is_s14_agreed ? t('ov_s14_agreed_desc', 'Multiplier bypassed per CBA') : t('ov_s14_standard_desc', 'Standard multipliers enforced')}
            </p>
          </div>
        </div>

        {lines.length > 0 && (
          <>
            <Separator className="my-4" />
            <div className="space-y-2">
              <span className="text-xs font-semibold text-foreground uppercase tracking-wider">
                {t('ov_comp_totals', 'Batch Compensation Component Totals')}
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-2.5 rounded border bg-card">
                  <span className="text-muted-foreground">{t('ov_net_land', 'Net Land Value:')}</span>
                  <div className="font-semibold font-mono text-sm mt-0.5">{formatINR(totalLand)}</div>
                </div>
                <div className="p-2.5 rounded border bg-card">
                  <span className="text-muted-foreground">{t('ov_net_asset', 'Net Asset Value:')}</span>
                  <div className="font-semibold font-mono text-sm mt-0.5">{formatINR(totalAssets)}</div>
                </div>
                <div className="p-2.5 rounded border bg-card">
                  <span className="text-muted-foreground">{t('ov_total_solatium', 'Total Solatium:')}</span>
                  <div className="font-semibold font-mono text-sm mt-0.5 text-info-soft-foreground">{formatINR(totalSolatium)}</div>
                </div>
                <div className="p-2.5 rounded border bg-card">
                  <span className="text-muted-foreground">{t('ov_total_escalation', 'Total Escalation:')}</span>
                  <div className="font-semibold font-mono text-sm mt-0.5 text-warning">{formatINR(totalEscalation)}</div>
                </div>
              </div>
            </div>
          </>
        )}
      </CollapsibleSectionCard>

      {/* Interactive Simulation Panel */}
      <CollapsibleSectionCard
        title={t('ov_simulator_title', 'Statutory Math Simulator')}
        subtitle={t('ov_simulator_subtitle', "Test individual land & asset scenarios using this batch's configuration")}
        icon={Layers}
        defaultOpen={false}
      >
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-1 border-r pr-4">
            <div className="space-y-1">
              <Label className="text-xs font-medium">{t('ov_sim_land', 'Simulated Base Land Value (₹)')}</Label>
              <Input
                type="number"
                value={simLand}
                onChange={(e) => setSimLand(e.target.value)}
                placeholder="1000000"
                className="h-8 text-xs font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-medium">{t('ov_sim_asset', 'Simulated Asset Value (₹)')}</Label>
              <Input
                type="number"
                value={simAsset}
                onChange={(e) => setSimAsset(e.target.value)}
                placeholder="150000"
                className="h-8 text-xs font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-medium">{t('f_years', 'Years Since Notification')}</Label>
              <Input
                type="number"
                step="0.1"
                min="0"
                max="15"
                value={simYears}
                onChange={(e) => setSimYears(Number(e.target.value))}
                className="h-8 text-xs font-mono"
              />
            </div>
          </div>
          <div className="lg:col-span-2">
            <MathPreviewPanel
              result={simPreview}
              loading={simLoading}
              formula={simPreview?.formula}
            />
          </div>
        </div>
      </CollapsibleSectionCard>
    </div>
  )
}
